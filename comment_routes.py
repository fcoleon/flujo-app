from validation import integer_field
from permissions import can_task
from task_domain import now, record
from web_helpers import respond
from descriptions import sanitize_description
from html.parser import HTMLParser


def comment_body(value, rich=False):
    if not isinstance(value, str) or not value.strip():
        raise ValueError('Escribe un comentario')
    value = value.strip()
    if len(value) > 10000:
        raise ValueError('El comentario es demasiado largo')
    if rich:
        value = sanitize_description(value)
        class Text(HTMLParser):
            def __init__(self):
                super().__init__(); self.parts = []
            def handle_data(self, data):
                self.parts.append(data)
        text = Text(); text.feed(value)
        if not ''.join(text.parts).strip():
            raise ValueError('Escribe un comentario')
    return value

def create_comment(c,u,b):
    tid = integer_field(b['task_id'])
    body = b.get('body', '')
    if not can_task(c, u, tid, True):
        raise PermissionError('Sin permiso para comentar')
    body = comment_body(body, b.get('format') == 'html')
    c.execute('INSERT INTO comments(task_id,user_id,body,created_at) VALUES(?,?,?,?)', (tid, u['id'], body, now()))
    import slack_notify
    slack_notify.enqueue(c, 'comment', tid, u['id'])


def update_comment(c,u,b):
    comment = c.execute('SELECT id,task_id,user_id,body FROM comments WHERE id=?', (integer_field(b['id']),)).fetchone()
    if not comment:
        return respond({'error': 'Comentario no encontrado'}, 404)
    if comment['user_id'] != u['id'] or not can_task(c, u, comment['task_id'], True):
        raise PermissionError('Sin permiso para editar este comentario')
    body = comment_body(b.get('body'), b.get('format') == 'html')
    if body != comment['body']:
        c.execute('UPDATE comments SET body=? WHERE id=?', (body, comment['id']))
        record(c, comment['task_id'], u['id'], 'editó un comentario')
    return respond({'ok': True, 'body': body, 'body_html': sanitize_description(body)})
