import hmac
import secrets
from validation import integer_field, text_field
from auth import current_user, hashpw, rotate_session, session_response
from web_helpers import respond
from task_domain import record

def update_workspace(c,u,b):
    if not u['admin']: raise PermissionError('Solo un administrador del workspace puede cambiar el nombre')
    name=b.get('name')
    if not isinstance(name,str) or not name.strip() or len(name.strip())>120: raise ValueError('El nombre debe tener entre 1 y 120 caracteres')
    c.execute("UPDATE app_meta SET value=? WHERE key='workspace_name'",(name.strip(),))


def block_user(c,u,b):
    if not u['admin']: raise PermissionError('Solo un administrador del workspace puede bloquear usuarios')
    target=integer_field(b['user_id']); blocked=b.get('blocked')
    if type(blocked) is not bool: raise ValueError('Estado de bloqueo inválido')
    if target==u['id']: raise ValueError('No puedes bloquear tu propia cuenta')
    if not c.execute('SELECT 1 FROM users WHERE id=? AND deleted=0',(target,)).fetchone(): raise ValueError('Usuario no encontrado')
    c.execute('UPDATE users SET blocked=? WHERE id=?',(int(blocked),target))

def delete_user(c,u,b):
    if not u['admin']: raise PermissionError('Solo un administrador del workspace puede eliminar usuarios')
    target=integer_field(b['user_id'])
    if target==u['id']: raise ValueError('No puedes eliminar tu propia cuenta')
    user=c.execute('SELECT name FROM users WHERE id=? AND deleted=0',(target,)).fetchone()
    if not user: raise ValueError('Usuario no encontrado')
    for task in c.execute('SELECT id FROM tasks WHERE assignee_id=?',(target,)).fetchall():
        c.execute('UPDATE tasks SET assignee_id=NULL WHERE id=?',(task['id'],))
        record(c,task['id'],u['id'],f"quitó al responsable «{user['name']}» al eliminar su cuenta")
    c.execute('UPDATE users SET deleted=1,blocked=1,password=?,salt=? WHERE id=?',(secrets.token_hex(32),secrets.token_hex(16),target))
    c.execute('DELETE FROM sessions WHERE user_id=?',(target,))
    c.execute('DELETE FROM members WHERE user_id=?',(target,))
    c.execute("UPDATE mcp_tokens SET revoked_at=datetime('now') WHERE user_id=? AND revoked_at IS NULL",(target,))


def update_profile(c,u,b):
    c.execute('BEGIN IMMEDIATE')
    u=current_user(c)
    if not u: return respond({'error':'Inicia sesión'},401)
    if c.execute('SELECT blocked FROM users WHERE id=?',(u['id'],)).fetchone()['blocked']: return respond({'error':'Has sido bloqueado de este workspace, contacta a tu admin para más información','blocked':True},403)
    name=b.get('name')
    if not isinstance(name,str) or not name.strip() or len(name.strip())>120: raise ValueError('El nombre debe tener entre 1 y 120 caracteres')
    current=b.get('current_password',''); new=b.get('new_password',''); confirmation=b.get('confirm_password','')
    if not all(isinstance(value,str) for value in (current,new,confirmation)): raise ValueError('Contraseña inválida')
    if current or new or confirmation:
        if len(new)<8: raise ValueError('La nueva contraseña debe tener al menos 8 caracteres')
        if new!=confirmation: raise ValueError('Las contraseñas nuevas no coinciden')
        credentials=c.execute('SELECT password,salt FROM users WHERE id=?',(u['id'],)).fetchone()
        if not hmac.compare_digest(credentials['password'],hashpw(current,credentials['salt'])): raise ValueError('La contraseña actual es incorrecta')
        salt=secrets.token_hex(16)
        c.execute('UPDATE users SET password=?,salt=? WHERE id=?',(hashpw(new,salt),salt,u['id']))
    c.execute('UPDATE users SET name=? WHERE id=?',(name.strip(),u['id']))
    if current or new or confirmation:
        token=rotate_session(c,u['id'])
        return session_response(token)


def create_user(c,u,b):
    if not u['admin']: raise PermissionError('Solo el administrador del workspace puede crear usuarios')
    name=text_field(b,'name').strip(); username=text_field(b,'username').strip().lower(); pw=text_field(b,'password')
    if not name or not username or len(pw)<8: raise ValueError('Completa los campos; la contraseña debe tener al menos 8 caracteres')
    s=secrets.token_hex(16); c.execute('INSERT INTO users(name,username,password,salt,admin,must_change_password) VALUES(?,?,?,?,?,1)',(name,username,hashpw(pw,s),s,int(bool(b.get('admin')))))
