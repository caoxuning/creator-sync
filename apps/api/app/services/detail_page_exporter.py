"""Fixed offline renderer. Only server-generated asset paths enter attributes."""
import base64
from html import escape
from io import BytesIO
import json
import zipfile

from app.errors import ApiError

MAX_IMAGE_BYTES = 24 * 1024 * 1024
# Base64 expansion, escaped 128-KiB text, and fixed template/ZIP overhead.
MAX_OUTPUT_BYTES = MAX_IMAGE_BYTES * 4 // 3 + 2 * 1024 * 1024
EXTENSIONS = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'}
CSS = 'body{margin:0;font:16px/1.6 sans-serif;color:#202124;background:#fff}main{max-width:960px;margin:auto;padding:24px;overflow-wrap:anywhere}img{max-width:100%;height:auto}figure{margin:24px 0}p,figcaption,td,th{white-space:pre-wrap}table{width:100%;border-collapse:collapse}td,th{padding:8px;text-align:left;border-bottom:1px solid #ddd}'


class BoundedBuffer(BytesIO):
    def __init__(self, max_bytes=MAX_OUTPUT_BYTES):
        super().__init__()
        self.max_bytes = max_bytes

    def write(self, data):
        if self.tell() + len(data) > self.max_bytes:
            raise ApiError(409, 'page_export_limit', 'Page export exceeds size limits')
        return super().write(data)


def render(content, sources):
    parts = ['<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
             '<title>' + escape(content.title) + '</title><style>' + CSS + '</style></head><body><main>',
             '<h1>' + escape(content.title) + '</h1>']
    for block in content.blocks:
        if block.type == 'heading':
            parts.append(f'<h{block.level}>' + escape(block.text) + f'</h{block.level}>')
        elif block.type == 'text':
            parts.append('<p>' + escape(block.text) + '</p>')
        elif block.type == 'image':
            parts.append('<figure><img src="' + escape(sources[(block.kind, str(block.media_id))], quote=True)
                         + '" alt="' + escape(block.alt, quote=True) + '"><figcaption>' + escape(block.caption) + '</figcaption></figure>')
        elif block.type == 'parameters':
            parts.append('<table><tbody>')
            for row in block.rows:
                parts.append('<tr><th>' + escape(row.key) + '</th><td>' + escape(row.value) + '</td><td>' + escape(row.unit) + '</td></tr>')
            parts.append('</tbody></table>')
    parts.append('</main></body></html>')
    return ''.join(parts).encode('utf-8')


def build(content, manifest, resources, kind, *, formal=False, max_image_bytes=None):
    output_limit = MAX_OUTPUT_BYTES if max_image_bytes is None else max_image_bytes * 4 // 3 + 2 * 1024 * 1024
    image_limit = MAX_IMAGE_BYTES if max_image_bytes is None else max_image_bytes
    if kind == 'html':
        inline_size = sum(4 * ((len(resources[(block.kind, str(block.media_id))]) + 2) // 3)
                          for block in content.blocks if block.type == 'image')
        if inline_size > image_limit * 4 // 3 + 4 * 20:
            raise ApiError(409, 'page_export_limit', 'Page export exceeds size limits')
        sources = {(m['kind'], m['id']): 'data:' + m['mime_type'] + ';base64,' + base64.b64encode(resources[(m['kind'], m['id'])]).decode('ascii') for m in manifest}
        result = render(content, sources)
        if len(result) > output_limit:
            raise ApiError(409, 'page_export_limit', 'Page export exceeds size limits')
        return result
    sources = {(m['kind'], m['id']): 'assets/' + m['name'] for m in manifest}
    with BoundedBuffer(output_limit) as output:
        with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_STORED) as archive:
            archive.writestr('index.html', render(content, sources))
            for m in manifest:
                archive.writestr('assets/' + m['name'], resources[(m['kind'], m['id'])])
            archive.writestr('manifest.json', json.dumps(manifest, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
            archive.writestr('README.txt', 'Open index.html locally. Keep the assets directory beside it. '
                + ('This is a frozen formal detail-page delivery.\n' if formal else 'This is a private saved version, not a formal delivery.\n'))
        return output.getvalue()
