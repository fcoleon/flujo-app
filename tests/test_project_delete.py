import os
import tempfile
import unittest

import app


class ProjectDeleteTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.old_db=app.DB;app.DB=os.path.join(self.tmp.name,'test.db')
        self.addCleanup(self.tmp.cleanup);self.addCleanup(setattr,app,'DB',self.old_db)
        app.init()
        with app.db() as c:
            c.execute("INSERT INTO users(id,name,username,password,salt,admin) VALUES(1,'Admin','admin','','',1)")
            c.execute("INSERT INTO users(id,name,username,password,salt,admin) VALUES(2,'Editor','editor','','',0)")
            c.executemany('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,4102444800)',[('1',1),('2',2)])
            for p in (1,2):
                c.execute('INSERT INTO projects(id,name) VALUES(?,?)',(p,str(p)))
                c.execute('INSERT INTO columns(id,project_id,name,position) VALUES(?,?,?,0)',(p,p,'Columna'))
                app.ensure_base_type(c,p)
            c.execute("INSERT INTO members VALUES(1,2,'editor')")

    def request(self,path,body=None,user=1,status=200):
        client=app.app.test_client();client.set_cookie('session',str(user))
        response=client.get('/api/'+path) if body is None else client.post('/api/'+path,json=body)
        self.assertEqual(response.status_code,status,response.get_json());return response.get_json()

    def task(self,title,**extra):
        return self.request('tasks',{'title':title,'project_id':1,'column_id':1,**extra})['id']

    def test_mixed_actions_keep_shared_and_history(self):
        open_task=self.task('Pendiente')
        done=self.task('Finalizada')
        shared=self.task('Compartida')
        child=self.request('tasks',{'title':'Subtarea','parent_id':done})['id']
        self.request('task/project',{'id':shared,'project_id':2})
        with app.db() as c:
            c.execute('UPDATE tasks SET status_id=(SELECT id FROM task_statuses WHERE type_id=tasks.type_id AND is_done=1) WHERE id=?',(done,))
        summary=self.request('projects/1/deletion-summary')
        self.assertEqual(summary['counts'],{'open':{'exclusive':2,'shared':1},'done':{'exclusive':1,'shared':0}})
        self.request('projects/delete',{'project_id':1,'snapshot_token':summary['token'],'actions':{'open':'remove','done':'delete'}})
        with app.db() as c:
            self.assertIsNone(c.execute('SELECT 1 FROM tasks WHERE id=?',(done,)).fetchone())
            self.assertIsNotNone(c.execute('SELECT 1 FROM tasks WHERE id=?',(child,)).fetchone())
            self.assertIsNone(c.execute('SELECT parent_id FROM tasks WHERE id=?',(child,)).fetchone()[0])
            self.assertEqual(c.execute('SELECT project_id FROM placements WHERE task_id=?',(shared,)).fetchone()[0],2)
            self.assertIsNone(c.execute('SELECT 1 FROM placements WHERE task_id=?',(open_task,)).fetchone())
            self.assertEqual(c.execute('SELECT ty.project_id FROM tasks t JOIN task_types ty ON ty.id=t.type_id WHERE t.id=?',(shared,)).fetchone()[0],2)
            self.assertIsNone(c.execute('SELECT 1 FROM projects WHERE id=1').fetchone())

    def test_transfer_and_snapshot_validation(self):
        task=self.task('Mover')
        summary=self.request('projects/1/deletion-summary')
        self.request('projects/1/deletion-summary',user=2,status=403)
        self.request('projects/delete',{'project_id':1,'snapshot_token':summary['token'],'actions':{'open':'move','done':'remove'},'destination_id':2},user=2,status=403)
        self.task('Nueva')
        payload={'project_id':1,'snapshot_token':summary['token'],'actions':{'open':'move','done':'remove'},'destination_id':2}
        self.request('projects/delete',payload,status=400)
        payload['snapshot_token']=self.request('projects/1/deletion-summary')['token']
        self.request('projects/delete',payload)
        with app.db() as c:
            row=c.execute('SELECT p.project_id,s.is_done FROM tasks t JOIN placements p ON p.task_id=t.id JOIN task_statuses s ON s.id=t.status_id WHERE t.id=?',(task,)).fetchone()
            self.assertEqual(tuple(row),(2,0))

    def test_separate_subtask_actions_and_completed_transfer(self):
        parent=self.task('Principal')
        child=self.request('tasks',{'title':'Subtarea','parent_id':parent})['id']
        with app.db() as c:
            c.execute('UPDATE tasks SET status_id=(SELECT id FROM task_statuses WHERE type_id=tasks.type_id AND is_done=1) WHERE id=?',(child,))
        summary=self.request('projects/1/deletion-summary')
        self.request('projects/delete',{'project_id':1,'snapshot_token':summary['token'],
                     'actions':{'open':'remove','done':'move'},'destination_id':2})
        with app.db() as c:
            row=c.execute('''SELECT t.parent_id,p.project_id,s.is_done,ty.project_id FROM tasks t
                            JOIN placements p ON p.task_id=t.id JOIN task_statuses s ON s.id=t.status_id
                            JOIN task_types ty ON ty.id=t.type_id WHERE t.id=?''',(child,)).fetchone()
            self.assertEqual(tuple(row),(parent,2,1,2))

    def test_shared_tasks_are_never_deleted_and_invalid_destination_rolls_back(self):
        task=self.task('Compartida')
        self.request('task/project',{'id':task,'project_id':2})
        summary=self.request('projects/1/deletion-summary')
        payload={'project_id':1,'snapshot_token':summary['token'],'actions':{'open':'move','done':'remove'},'destination_id':99}
        self.request('projects/delete',payload,status=400)
        with app.db() as c:
            self.assertEqual(c.execute('SELECT COUNT(*) FROM placements WHERE task_id=?',(task,)).fetchone()[0],2)
        payload['actions']={'open':'delete','done':'delete'}
        self.request('projects/delete',payload)
        with app.db() as c:
            self.assertEqual(c.execute('SELECT project_id FROM placements WHERE task_id=?',(task,)).fetchone()[0],2)

    def test_snapshot_rejects_new_comments_and_preserves_detached_type(self):
        task=self.task('Sin proyecto después')
        self.request('task/project',{'id':task,'project_id':1,'remove':True})
        summary=self.request('projects/1/deletion-summary')
        self.request('comments',{'task_id':task,'body':'Nuevo comentario'})
        payload={'project_id':1,'snapshot_token':summary['token'],'actions':{'open':'remove','done':'remove'}}
        self.request('projects/delete',payload,status=400)
        payload['snapshot_token']=self.request('projects/1/deletion-summary')['token']
        self.request('projects/delete',payload)
        with app.db() as c:
            self.assertIsNone(c.execute('SELECT ty.project_id FROM tasks t JOIN task_types ty ON ty.id=t.type_id WHERE t.id=?',(task,)).fetchone()[0])
            self.assertEqual(c.execute('SELECT body FROM comments WHERE task_id=?',(task,)).fetchone()[0],'Nuevo comentario')
