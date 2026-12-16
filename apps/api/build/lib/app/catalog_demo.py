"""Explicit development catalog fixtures. Never imported by app startup."""
import argparse
import json
from pathlib import Path
from uuid import UUID, NAMESPACE_URL, uuid5

from sqlalchemy import select
from starlette.datastructures import UploadFile

from app.catalog_schemas import BrandInput, CategoryInput, MediaInput, ProductInput, SkuInput
from app.config import Settings
from app.db import Database
from app.models import Brand, Category, Media, Membership, Product, Sku, User, Workspace
from app.services import catalog, catalog_media
from app.services.common import audit

NOTE = '【演示数据】品牌、商品及全部参数均为构造，仅用于本地体验；图片为资料示意，不代表实物规格或商业授权背书。'
BRANDS = {
    'outdoor': ('山野户外 · 演示', '面向周末露营与轻量出行的构造品牌。', '保持自然光和真实材质；不改变帐篷结构，不虚构防水认证。'),
    'home': ('慢日家居 · 演示', '面向日常饮用与桌面布置的构造品牌。', '主体完整，保留陶瓷与玻璃质感；容量、尺寸以SKU资料为准。'),
    'digital': ('轻序数码 · 演示', '面向日常听音与桌面效率的构造品牌。', '展示接口、按键与使用场景；不虚构兼容性、续航或降噪认证。'),
}
CATEGORIES = {'camping': '户外露营 · 演示', 'drink': '杯具饮用 · 演示', 'decor': '家居摆件 · 演示', 'audio': '音频设备 · 演示', 'desk': '桌面外设 · 演示'}

# Each variant is (code suffix, label, [(parameter, value, unit)]).
DEMO_PRODUCTS = [
    {'key':'tent-light','brand':'outdoor','category':'camping','name':'轻行双人帐篷','image':'tent.jpg','description':'供详情页展示外观、收纳方式和适用人数的演示商品。', 'variants':[
        ('2P','双人基础款',[('适用人数','2','人'),('重量','2.2','kg'),('收纳长度','45','cm')]),
        ('2P-PLUS','双人扩展款',[('适用人数','2','人'),('重量','2.6','kg'),('收纳长度','48','cm')])]},
    {'key':'tent-weekend','brand':'outdoor','category':'camping','name':'周末三人帐篷','image':'weekend.jpg','description':'用于体验同一品牌下多个商品与独立SKU的管理。', 'variants':[
        ('3P','三人标准款',[('适用人数','3','人'),('重量','3.1','kg'),('展开宽度','210','cm')]),
        ('3P-WIDE','三人加宽款',[('适用人数','3','人'),('重量','3.5','kg'),('展开宽度','240','cm')])]},
    {'key':'camp-kit','brand':'outdoor','category':'camping','name':'林间营地组合','image':'camp.jpg','description':'组合商品演示。后续制作需求可引用其规格，但当前不包含库存或销售。', 'variants':[
        ('BASIC','双人组合',[('适用人数','2','人'),('组成','帐篷、地垫、收纳袋',''),('套装重量','3.4','kg')]),
        ('FAMILY','家庭组合',[('适用人数','3','人'),('组成','帐篷、地垫、收纳袋、整理袋',''),('套装重量','4.2','kg')])]},
    {'key':'mug-daily','brand':'home','category':'drink','name':'日常陶瓷杯','image':'mug.jpg','description':'商品事实与视觉规范分开保存的示例，图片不用于推断容量。', 'variants':[
        ('300','暖白 300mL',[('材质','陶瓷',''),('容量','300','mL'),('高度','8.5','cm')]),
        ('420','暖白 420mL',[('材质','陶瓷',''),('容量','420','mL'),('高度','10','cm')])]},
    {'key':'vase-clear','brand':'home','category':'decor','name':'透明玻璃花器','image':'vase.jpg','description':'用于桌面摆件类商品的图片预览与参数维护。', 'variants':[
        ('S','小号',[('材质','玻璃',''),('高度','18','cm'),('口径','6','cm')]),
        ('L','大号',[('材质','玻璃',''),('高度','24','cm'),('口径','8','cm')])]},
    {'key':'cup-saucer','brand':'home','category':'drink','name':'午后杯碟组合','image':'mug.jpg','description':'杯具组合示例，演示分类筛选与同一图片资料在不同商品下的独立关联。', 'variants':[
        ('ONE','单人杯碟',[('材质','陶瓷',''),('杯容量','300','mL'),('套装数量','1','套')]),
        ('TWO','双人杯碟',[('材质','陶瓷',''),('杯容量','300','mL'),('套装数量','2','套')])]},
    {'key':'headphone','brand':'digital','category':'audio','name':'随行头戴耳机','image':'headphone.jpg','description':'用于演示音频设备类资料；不代表照片中真实产品的性能参数。', 'variants':[
        ('STD','标准款',[('佩戴方式','头戴式',''),('重量','230','g'),('颜色','白色','')]),
        ('LIGHT','轻量款',[('佩戴方式','头戴式',''),('重量','210','g'),('颜色','白色','')])]},
    {'key':'keyboard','brand':'digital','category':'desk','name':'背光桌面键盘','image':'keyboard.jpg','description':'演示用外设，按键数量和连接方式仅为构造数据。', 'variants':[
        ('87','紧凑布局',[('按键数量','87','键'),('连接方式','USB',''),('背光','单色','')]),
        ('104','完整布局',[('按键数量','104','键'),('连接方式','USB',''),('背光','单色','')])]},
    {'key':'desktop-kit','brand':'digital','category':'desk','name':'创作桌面组合','image':'desktop.jpg','description':'以桌面场景作为通用示意图，体验组合商品的资料管理。', 'variants':[
        ('COMPACT','紧凑组合',[('组成','键盘、鼠标、桌垫',''),('桌垫宽度','60','cm'),('桌垫深度','30','cm')]),
        ('WIDE','宽幅组合',[('组成','键盘、鼠标、桌垫',''),('桌垫宽度','80','cm'),('桌垫深度','40','cm')])]},
    {'key':'mug-old','brand':'home','category':'drink','name':'初代陶瓷杯（归档样例）','image':'mug.jpg','archived':True,'description':'已归档的演示商品。可在已归档中打开并恢复，验证资料不会被删除。', 'variants':[
        ('250','旧版 250mL',[('材质','陶瓷',''),('容量','250','mL')]),
        ('350','旧版 350mL',[('材质','陶瓷',''),('容量','350','mL')])]},
]


def identity(wid, kind, key):
    return uuid5(NAMESPACE_URL, f'brand-content-demo:v1:{wid}:{kind}:{key}')


def populate(db, wid, actor_id):
    actor = db.get(User, actor_id)
    if actor is None:
        raise ValueError('Seed actor not found')
    catalog.authorize(db, wid, actor, manager=True)
    counts = {'brands':0, 'categories':0, 'products':0, 'skus':0}
    try:
        for key, (name, description, guidelines) in BRANDS.items():
            bid = identity(wid, 'brand', key)
            if db.get(Brand, bid) is None:
                data = BrandInput(name=name, description=f'{NOTE}\n{description}', guidelines=guidelines)
                db.add(Brand(id=bid, workspace_id=wid, name_key=data.name.casefold(), **data.model_dump()))
                counts['brands'] += 1
        for key, name in CATEGORIES.items():
            cid = identity(wid, 'category', key)
            if db.get(Category, cid) is None:
                data = CategoryInput(name=name)
                db.add(Category(id=cid, workspace_id=wid, name_key=data.name.casefold(), **data.model_dump()))
                counts['categories'] += 1
        db.flush()
        for spec in DEMO_PRODUCTS:
            pid = identity(wid, 'product', spec['key'])
            bid = identity(wid, 'brand', spec['brand'])
            if db.get(Product, pid) is None:
                data = ProductInput(name=f"{spec['name']} · 演示", brand_id=bid, category_id=identity(wid, 'category', spec['category']), description=f"{NOTE}\n{spec['description']}")
                db.add(Product(id=pid, workspace_id=wid, archived=spec.get('archived',False), **data.model_dump()))
                counts['products'] += 1
            db.flush()
            for suffix, name, parameters in spec['variants']:
                sid = identity(wid, 'sku', f"{spec['key']}:{suffix}")
                if db.get(Sku, sid) is None:
                    data = SkuInput(code=f"DEMO-{spec['key']}-{suffix}", name=name, parameters=[{'key':k,'value':v,'unit':unit} for k,v,unit in parameters])
                    db.add(Sku(id=sid, workspace_id=wid, brand_id=bid, product_id=pid, **data.model_dump()))
                    counts['skus'] += 1
        if any(counts.values()):
            audit(db, actor.id, 'catalog.demo.seed', wid, batch='catalog-v1', created=counts)
        db.commit()
        return counts
    except BaseException:
        db.rollback()
        raise


def add_images(db, settings, wid, actor_id, assets):
    actor = db.get(User, actor_id)
    counts = {'images':0}
    # Do not alter an existing record, including an archived sample or hand-edited fields.
    for spec in DEMO_PRODUCTS:
        pid = identity(wid, 'product', spec['key'])
        product = db.get(Product, pid)
        if product is None or product.archived:
            continue
        name = f"demo-{spec['key']}-reference.jpg"
        if db.scalar(select(Media.id).where(Media.workspace_id==wid, Media.product_id==pid, Media.filename==name)):
            continue
        source = assets / spec['image']
        if not source.is_file():
            raise ValueError(f'Missing demo image: {source.name}')
        with source.open('rb') as content:
            upload = UploadFile(content, filename=name)
            catalog_media.create(db, actor, wid, MediaInput(brand_id=product.brand_id,product_id=pid), upload, settings.catalog_storage_dir)
        counts['images'] += 1
    return counts


def main():
    parser = argparse.ArgumentParser(description='Explicit development-only catalog seed; does not create users or overwrite records.')
    parser.add_argument('--workspace', type=UUID, required=True)
    parser.add_argument('--confirm-development', action='store_true', required=True)
    parser.add_argument('--assets', type=Path)
    args = parser.parse_args()
    settings = Settings()
    if settings.environment != 'development':
        parser.error('Only development environment is allowed')
    database = Database(settings.database_url)
    try:
        with database.sessions() as db:
            workspace = db.get(Workspace, args.workspace)
            owner = db.scalar(select(Membership).where(Membership.workspace_id==args.workspace, Membership.role=='owner'))
            if workspace is None or owner is None:
                parser.error('Target workspace or owner missing; nothing created')
            result = populate(db, args.workspace, owner.user_id)
            if args.assets:
                result.update(add_images(db, settings, args.workspace, owner.user_id, args.assets.resolve()))
            print(json.dumps({'workspace_id':str(args.workspace),'created':result},ensure_ascii=True))
    finally:
        database.engine.dispose()


if __name__ == '__main__':
    main()
