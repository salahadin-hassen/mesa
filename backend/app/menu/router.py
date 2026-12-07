from fastapi import APIRouter, File, Query, Response, UploadFile, status
from sqlalchemy import func, or_, select

from app.core.errors import conflict, not_found
from app.deps import DB, AdminUser
from app.menu.images import delete_media, save_menu_image
from app.menu.schemas import (
    AdminCategoryOut,
    CategoryIn,
    CategoryOut,
    CategoryPatch,
    ItemIn,
    ItemOut,
    ItemPatch,
    MenuOut,
)
from app.menu.service import ITEM_LOAD, apply_item, unique_slug
from app.models import Category, MenuItem

router = APIRouter(tags=["menu"])


# ------------------------------------------------------------ public


@router.get("/menu", response_model=MenuOut)
def public_menu(db: DB) -> dict:
    categories = db.scalars(
        select(Category).where(Category.is_active).order_by(Category.position, Category.id)
    ).all()
    items = db.scalars(
        select(MenuItem)
        .options(ITEM_LOAD)
        .where(MenuItem.category_id.in_([c.id for c in categories]))
        .order_by(MenuItem.position, MenuItem.id)
    ).all()
    by_cat: dict[int, list[MenuItem]] = {}
    for it in items:
        by_cat.setdefault(it.category_id, []).append(it)
    return {
        "categories": [
            {**CategoryOut.model_validate(c).model_dump(), "items": by_cat.get(c.id, [])} for c in categories
        ]
    }


@router.get("/menu/items/{slug}", response_model=ItemOut)
def public_item(slug: str, db: DB) -> MenuItem:
    item = db.scalar(
        select(MenuItem).options(ITEM_LOAD).join(Category).where(MenuItem.slug == slug, Category.is_active)
    )
    if item is None:
        raise not_found("Menu item")
    return item


# ------------------------------------------------------------ admin: categories


@router.get("/admin/menu/categories", response_model=list[AdminCategoryOut])
def admin_categories(db: DB, _: AdminUser) -> list[dict]:
    counts = dict(db.execute(select(MenuItem.category_id, func.count()).group_by(MenuItem.category_id)).all())
    cats = db.scalars(select(Category).order_by(Category.position, Category.id)).all()
    return [{**CategoryOut.model_validate(c).model_dump(), "item_count": counts.get(c.id, 0)} for c in cats]


@router.post("/admin/menu/categories", response_model=CategoryOut, status_code=201)
def create_category(payload: CategoryIn, db: DB, _: AdminUser) -> Category:
    cat = Category(**payload.model_dump(), slug=unique_slug(db, Category, payload.name))
    db.add(cat)
    db.commit()
    return cat


@router.patch("/admin/menu/categories/{category_id}", response_model=CategoryOut)
def update_category(category_id: int, payload: CategoryPatch, db: DB, _: AdminUser) -> Category:
    cat = db.get(Category, category_id)
    if cat is None:
        raise not_found("Category")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] != cat.name:
        cat.slug = unique_slug(db, Category, data["name"], exclude_id=cat.id)
    for k, v in data.items():
        setattr(cat, k, v)
    db.commit()
    return cat


@router.delete("/admin/menu/categories/{category_id}", status_code=204)
def delete_category(category_id: int, db: DB, _: AdminUser) -> Response:
    cat = db.get(Category, category_id)
    if cat is None:
        raise not_found("Category")
    if db.scalar(select(func.count()).where(MenuItem.category_id == category_id)):
        raise conflict("category_not_empty", "Move or delete this category's items first")
    db.delete(cat)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------ admin: items


@router.get("/admin/menu/items", response_model=list[ItemOut])
def admin_items(
    db: DB, _: AdminUser, category_id: int | None = None, q: str | None = Query(default=None, max_length=80)
) -> list[MenuItem]:
    stmt = (
        select(MenuItem)
        .options(ITEM_LOAD)
        .join(Category)
        .order_by(Category.position, MenuItem.position, MenuItem.id)
    )
    if category_id:
        stmt = stmt.where(MenuItem.category_id == category_id)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(MenuItem.name.ilike(like), MenuItem.description.ilike(like)))
    return list(db.scalars(stmt))


def _load_item(db: DB, item_id: int) -> MenuItem:
    item = db.scalar(select(MenuItem).options(ITEM_LOAD).where(MenuItem.id == item_id))
    if item is None:
        raise not_found("Menu item")
    return item


@router.get("/admin/menu/items/{item_id}", response_model=ItemOut)
def admin_item(item_id: int, db: DB, _: AdminUser) -> MenuItem:
    return _load_item(db, item_id)


@router.post("/admin/menu/items", response_model=ItemOut, status_code=201)
def create_item(payload: ItemIn, db: DB, _: AdminUser) -> MenuItem:
    item = MenuItem()
    item.modifier_groups = []
    apply_item(db, item, payload)
    db.add(item)
    db.commit()
    return _load_item(db, item.id)


@router.put("/admin/menu/items/{item_id}", response_model=ItemOut)
def update_item(item_id: int, payload: ItemIn, db: DB, _: AdminUser) -> MenuItem:
    item = _load_item(db, item_id)
    apply_item(db, item, payload)
    db.commit()
    return _load_item(db, item_id)


@router.patch("/admin/menu/items/{item_id}", response_model=ItemOut)
def patch_item(item_id: int, payload: ItemPatch, db: DB, _: AdminUser) -> MenuItem:
    item = _load_item(db, item_id)
    for k, v in payload.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(item, k, v)
    db.commit()
    return _load_item(db, item_id)


@router.delete("/admin/menu/items/{item_id}", status_code=204)
def delete_item(item_id: int, db: DB, _: AdminUser) -> Response:
    item = _load_item(db, item_id)
    image = item.image_path
    db.delete(item)
    db.commit()
    delete_media(image)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/admin/menu/items/{item_id}/image", response_model=ItemOut)
def upload_image(item_id: int, db: DB, _: AdminUser, file: UploadFile = File(...)) -> MenuItem:
    item = _load_item(db, item_id)
    old = item.image_path
    item.image_path = save_menu_image(file)
    db.commit()
    delete_media(old)
    return _load_item(db, item_id)


@router.delete("/admin/menu/items/{item_id}/image", response_model=ItemOut)
def remove_image(item_id: int, db: DB, _: AdminUser) -> MenuItem:
    item = _load_item(db, item_id)
    old = item.image_path
    item.image_path = None
    item.image_credit = ""
    db.commit()
    delete_media(old)
    return _load_item(db, item_id)
