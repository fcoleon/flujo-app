import re
import uuid
import hashlib
import json
import automations
from validation import integer_field, text_field
from flask import g
from permissions import role, task_projects
from task_domain import ensure_base_type, apply_project_base, record, delete_task, automate
from web_helpers import respond


COLUMN_COLORS = ('#a5a3ab', '#e7aa69', '#aa91dd', '#78b99a')


def create_project(c,u,b):
    if not u['admin']:
        raise PermissionError('Solo el administrador del workspace puede crear proyectos')
    name = text_field(b, 'name').strip()
    if not name:
        raise ValueError('El nombre es obligatorio')
    color = b.get('color', '#7765d7')
    description = b.get('description', '')
    if not isinstance(color, str) or not re.fullmatch('#[0-9a-fA-F]{6}', color):
        raise ValueError('Color inválido')
    if not isinstance(description, str):
        raise ValueError('La descripción debe ser texto')
    public_id = str(uuid.uuid4())
    p = c.execute('INSERT INTO projects(name,color,description,public_id) VALUES(?,?,?,?)', (name, color, description, public_id)).lastrowid
    c.execute('INSERT INTO members VALUES(?,?,?)', (p, u['id'], 'admin'))
    ensure_base_type(c, p)
    for i, n in enumerate(['Por hacer', 'En progreso', 'En revisión', 'Completado']):
        c.execute('INSERT INTO columns(project_id,name,position,color) VALUES(?,?,?,?)', (p, n, i, COLUMN_COLORS[i]))
    return respond({'id': p, 'public_id': public_id})


def update_project(c,u,b):
    p = integer_field(b['project_id'])
    project = c.execute('SELECT id,color FROM projects WHERE id=?', (p,)).fetchone()
    if not project:
        raise ValueError('Proyecto no encontrado')
    if role(c, u, p) != 'admin':
        raise PermissionError('Solo un administrador del proyecto puede editarlo')
    name = str(b.get('name', '')).strip()
    description = str(b.get('description', '')).strip()
    if not name or len(name) > 120:
        raise ValueError('El nombre debe tener entre 1 y 120 caracteres')
    if len(description) > 5000:
        raise ValueError('La descripción debe tener hasta 5000 caracteres')
    color = b.get('color', project['color'])
    if 'color' in b and (not isinstance(color, str) or not re.fullmatch('#[0-9a-fA-F]{6}', color)):
        raise ValueError('Color inválido')
    c.execute('UPDATE projects SET name=?,description=?,color=? WHERE id=?', (name, description, color, p))


def project_deletion_snapshot(c,project):
    tasks=c.execute('''WITH RECURSIVE affected(id) AS (
        SELECT task_id FROM placements WHERE project_id=?
        UNION SELECT t.id FROM tasks t JOIN affected a ON t.parent_id=a.id
    ) SELECT t.id,t.parent_id,t.type_id,t.status_id,s.is_done FROM tasks t
      JOIN task_statuses s ON s.id=t.status_id WHERE t.id IN (SELECT id FROM affected)
      OR t.type_id IN (SELECT id FROM task_types WHERE project_id=?) ORDER BY t.id''',(project,project)).fetchall()
    rows=[{'id':t['id'],'parent':t['parent_id'],'type':t['type_id'],'status':t['status_id'],
           'done':t['is_done'],'projects':sorted(task_projects(c,t['id']))} for t in tasks]
    revision=c.execute('SELECT revision FROM data_revision WHERE id=1').fetchone()[0]
    token=hashlib.sha256(json.dumps([revision,rows],sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return rows,token


def project_deletion_summary(c,u,project):
    if not c.execute('SELECT 1 FROM projects WHERE id=?',(project,)).fetchone(): raise ValueError('Proyecto no encontrado')
    if role(c,u,project)!='admin': raise PermissionError('Solo un administrador del proyecto puede eliminarlo')
    rows,token=project_deletion_snapshot(c,project)
    counts={key:{'exclusive':0,'shared':0} for key in ('open','done')}
    for row in rows:
        if project in row['projects']:
            counts['done' if row['done'] else 'open']['shared' if len(row['projects'])>1 else 'exclusive']+=1
    return respond({'counts':counts,'token':token})


def delete_project(c,u,b):
    project=integer_field(b['project_id'])
    source=c.execute('SELECT name FROM projects WHERE id=?',(project,)).fetchone()
    if not source: raise ValueError('Proyecto no encontrado')
    if role(c,u,project)!='admin': raise PermissionError('Solo un administrador del proyecto puede eliminarlo')
    rows,token=project_deletion_snapshot(c,project)
    if b.get('snapshot_token')!=token: raise ValueError('Las tareas del proyecto cambiaron; vuelve a abrir la confirmación')
    actions=b.get('actions')
    if not isinstance(actions,dict) or set(actions)!={'open','done'} or any(action not in ('delete','remove','move') for action in actions.values()):
        raise ValueError('Elige qué hacer con cada grupo de tareas')
    destination=None
    if 'move' in actions.values():
        dest=integer_field(b.get('destination_id'))
        if dest==project or not c.execute('SELECT 1 FROM projects WHERE id=?',(dest,)).fetchone() or role(c,u,dest) not in ('admin','editor'):
            raise ValueError('Selecciona un proyecto de destino donde puedas editar')
        destination=c.execute('SELECT id FROM columns WHERE project_id=? ORDER BY position,id LIMIT 1',(dest,)).fetchone()
        if not destination: raise ValueError('El proyecto de destino no tiene columnas')
    for row in rows:
        if project not in row['projects']: continue
        action=actions['done' if row['done'] else 'open']
        if action=='delete' and len(row['projects'])==1:
            delete_task(c,row['id'],u['id'])
            continue
        changed=False
        if action=='move':
            c.execute('''INSERT OR IGNORE INTO placements(task_id,project_id,column_id,position)
                         VALUES(?,?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM placements WHERE column_id=?))''',
                      (row['id'],dest,destination['id'],destination['id']))
            changed=apply_project_base(c,row['id'],dest)
        c.execute('DELETE FROM placements WHERE task_id=? AND project_id=?',(row['id'],project))
        record(c,row['id'],u['id'],'retiró la tarea del proyecto «'+source['name']+'» al eliminarlo',changed)
    remaining=c.execute('''SELECT t.id,s.is_done FROM tasks t JOIN task_types ty ON ty.id=t.type_id
                           JOIN task_statuses s ON s.id=t.status_id WHERE ty.project_id=?''',(project,)).fetchall()
    for task in remaining:
        projects=sorted(task_projects(c,task['id'])-{project})
        type_id=ensure_base_type(c,projects[0] if projects else None)
        status=c.execute('SELECT id FROM task_statuses WHERE type_id=? AND is_done=? ORDER BY position,id LIMIT 1',(type_id,task['is_done'])).fetchone()
        if not status: raise ValueError('El tipo base no tiene un estado equivalente')
        c.execute('UPDATE tasks SET type_id=?,status_id=? WHERE id=?',(type_id,status['id'],task['id']))
        record(c,task['id'],u['id'],'cambió al tipo base al eliminar el proyecto «'+source['name']+'»',True)
    c.execute('DELETE FROM projects WHERE id=?',(project,))


def change_member(c,u,b):
    p = integer_field(b['project_id'])
    if role(c, u, p) != 'admin':
        raise PermissionError('No tienes permisos para administrar este proyecto')
    if b.get('role') == 'remove':
        c.execute('DELETE FROM members WHERE project_id=? AND user_id=?', (p, integer_field(b['user_id'])))
    elif b.get('role') in ('admin', 'editor', 'viewer'):
        if not c.execute('SELECT 1 FROM users WHERE id=? AND deleted=0',(integer_field(b['user_id']),)).fetchone(): raise ValueError('Usuario no encontrado')
        c.execute('INSERT INTO members VALUES(?,?,?) ON CONFLICT(project_id,user_id) DO UPDATE SET role=excluded.role', (p, integer_field(b['user_id']), b['role']))
    else:
        raise ValueError('Rol inválido')


def create_column(c,u,b):
    p = integer_field(b['project_id'])
    name = text_field(b, 'name').strip()
    if role(c, u, p) not in ('admin', 'editor'):
        raise PermissionError('Sin permiso para editar')
    if not name:
        raise ValueError('El nombre es obligatorio')
    c.execute('INSERT INTO columns(project_id,name,position,color)\n                     SELECT ?,?,COALESCE(MAX(position),-1)+1,\n                     CASE COUNT(*) % 4 WHEN 0 THEN ? WHEN 1 THEN ? WHEN 2 THEN ? ELSE ? END\n                     FROM columns WHERE project_id=?', (p, name, *COLUMN_COLORS, p))


def update_column(c,u,b):
    col = integer_field(b['column_id'])
    name = b.get('name')
    column = c.execute('SELECT * FROM columns WHERE id=?', (col,)).fetchone()
    if not column:
        raise ValueError('Columna no encontrada')
    if role(c, u, column['project_id']) != 'admin':
        raise PermissionError('Solo un administrador del proyecto puede editar la columna')
    if not isinstance(name, str):
        raise ValueError('El nombre es obligatorio')
    name = name.strip()
    color = b.get('color', column['color'] or COLUMN_COLORS[0])
    if not name or len(name) > 100:
        raise ValueError('El nombre debe tener entre 1 y 100 caracteres')
    if not isinstance(color, str) or not re.fullmatch('#[0-9a-fA-F]{6}', color):
        raise ValueError('Color inválido')
    c.execute('UPDATE columns SET name=?,color=? WHERE id=?', (name, color, col))


def column_deletion_snapshot(col,tasks):
    return hashlib.sha256((','.join(map(str,[col]+sorted(tasks)))).encode()).hexdigest()


def deletion_summary(c,u,col):
    column=c.execute('SELECT project_id FROM columns WHERE id=?',(col,)).fetchone()
    if not column: raise ValueError('Columna no encontrada')
    if role(c,u,column['project_id']) != 'admin':
        raise PermissionError('Solo un administrador del proyecto puede eliminar la columna')
    tasks=[r['task_id'] for r in c.execute('SELECT task_id FROM placements WHERE project_id=? AND column_id=?',(column['project_id'],col))]
    return respond({'count':len(tasks),'token':column_deletion_snapshot(col,tasks)})


def delete_column(c,u,b):
    col = integer_field(b['column_id'])
    column = c.execute('SELECT * FROM columns WHERE id=?', (col,)).fetchone()
    if not column:
        raise ValueError('Columna no encontrada')
    project = column['project_id']
    if role(c, u, project) != 'admin':
        raise PermissionError('Solo un administrador del proyecto puede eliminar la columna')
    tasks = [r['task_id'] for r in c.execute('SELECT task_id FROM placements WHERE project_id=? AND column_id=? ORDER BY position,task_id', (project, col))]
    if 'snapshot_token' in b:
        token=b['snapshot_token']
        if not isinstance(token,str) or not re.fullmatch('[0-9a-f]{64}',token):
            raise ValueError('Token inválido')
        matches=token==column_deletion_snapshot(col,tasks)
    else:
        expected = b.get('task_ids')
        if not isinstance(expected, list) or any((type(x) is not int for x in expected)) or len(expected) != len(set(expected)):
            raise ValueError('Lista de tareas inválida')
        matches=set(tasks)==set(expected)
    if not matches:
        raise ValueError('Las tareas de la columna cambiaron; vuelve a abrir la confirmación')
    action = b.get('action')
    if tasks and action not in ('move', 'remove', 'delete'):
        raise ValueError('Elige qué hacer con las tareas')
    if not tasks and action not in (None, 'move', 'remove', 'delete'):
        raise ValueError('Opción inválida')
    if action == 'move':
        dest = b.get('destination_id')
        if type(dest) is not int or dest == col or (not c.execute('SELECT 1 FROM columns WHERE id=? AND project_id=?', (dest, project)).fetchone()):
            raise ValueError('Selecciona otra columna del mismo tablero')
        position = c.execute('SELECT COALESCE(MAX(position),-1)+1 FROM placements WHERE project_id=? AND column_id=?', (project, dest)).fetchone()[0]
        destination = c.execute('SELECT name FROM columns WHERE id=?', (dest,)).fetchone()['name']
        for tid in tasks:
            c.execute('UPDATE placements SET column_id=?,position=? WHERE task_id=? AND project_id=?', (dest, position, tid, project))
            position += 1
            record(c, tid, u['id'], 'movió a ' + destination + ' al eliminar la columna ' + column['name'])
    elif action == 'remove':
        for tid in tasks:
            c.execute('DELETE FROM placements WHERE task_id=? AND project_id=?', (tid, project))
            record(c, tid, u['id'], 'quitó la tarea de un proyecto al eliminar la columna ' + column['name'])
    elif action == 'delete':
        for tid in tasks:
            delete_task(c, tid, u['id'])
    c.execute('DELETE FROM columns WHERE id=?', (col,))
    g.disabled_automations.extend(automations.disable_invalid(c))
    if action == 'move':
        for tid in tasks:
            automate(c, tid, [('column', col, dest)], u['id'], project)


def reorder_columns(c,u,b):
    p = integer_field(b['project_id'])
    order = b.get('order')
    if role(c, u, p) not in ('admin', 'editor'):
        raise PermissionError('Sin permiso para editar')
    if not isinstance(order, list) or any((type(x) is not int for x in order)):
        raise ValueError('Orden inválido')
    current = {row['id'] for row in c.execute('SELECT id FROM columns WHERE project_id=?', (p,))}
    if len(order) != len(current) or set(order) != current:
        raise ValueError('El tablero cambió; vuelve a intentarlo')
    for position, col in enumerate(order):
        c.execute('UPDATE columns SET position=? WHERE project_id=? AND id=?', (position, p, col))
