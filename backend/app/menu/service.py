import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import unprocessable
from app.menu.schemas import GroupIn, ItemIn
from app.models import Category, MenuItem, ModifierGroup, ModifierOption

ITEM_LOAD = selectinload(MenuItem.modifier_groups).selectinload(ModifierGroup.options)


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "item"


def unique_slug(
    db: Session, model: type[Category] | type[MenuItem], name: str, exclude_id: int | None = None
) -> str:
    base = slugify(name)[:90]
    slug, n = base, 2
    while True:
        q = select(model.id).where(model.slug == slug)
        if exclude_id is not None:
            q = q.where(model.id != exclude_id)
        if db.scalar(q) is None:
            return slug
        slug, n = f"{base}-{n}", n + 1


def sync_groups(item: MenuItem, groups_in: list[GroupIn]) -> None:
    """Replace an item's modifier groups, keeping ids of groups/options that were resubmitted."""
    existing = {g.id: g for g in item.modifier_groups}
    new_groups: list[ModifierGroup] = []
    for gpos, g_in in enumerate(groups_in):
        group = existing.get(g_in.id) if g_in.id else None
        if g_in.id and group is None:
            raise unprocessable("invalid_group", f"Modifier group {g_in.id} does not belong to this item")
        if group is None:
            group = ModifierGroup()
        group.name, group.min_select, group.max_select, group.position = (
            g_in.name,
            g_in.min_select,
            g_in.max_select,
            gpos,
        )
        old_opts = {o.id: o for o in group.options}
        new_opts: list[ModifierOption] = []
        for opos, o_in in enumerate(g_in.options):
            opt = old_opts.get(o_in.id) if o_in.id else None
            if o_in.id and opt is None:
                raise unprocessable("invalid_option", f"Option {o_in.id} does not belong to {g_in.name}")
            if opt is None:
                opt = ModifierOption()
            opt.name, opt.price_delta, opt.is_default, opt.is_available, opt.position = (
                o_in.name,
                o_in.price_delta,
                o_in.is_default,
                o_in.is_available,
                opos,
            )
            new_opts.append(opt)
        group.options = new_opts
        new_groups.append(group)
    item.modifier_groups = new_groups


def apply_item(db: Session, item: MenuItem, data: ItemIn) -> MenuItem:
    if db.get(Category, data.category_id) is None:
        raise unprocessable("invalid_category", "Choose an existing category")
    if item.id is None or item.name != data.name:
        item.slug = unique_slug(db, MenuItem, data.name, exclude_id=item.id)
    for field in (
        "category_id",
        "name",
        "description",
        "base_price",
        "dietary_tags",
        "is_available",
        "is_featured",
        "position",
        "image_credit",
    ):
        setattr(item, field, getattr(data, field))
    sync_groups(item, data.modifier_groups)
    return item
