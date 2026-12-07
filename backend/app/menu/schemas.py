from decimal import Decimal
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator

DIETARY_TAGS = {"vegetarian", "vegan", "gluten-free", "spicy", "contains-nuts", "dairy-free"}


class OptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    price_delta: Decimal
    is_default: bool
    is_available: bool


class GroupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    min_select: int
    max_select: int
    options: list[OptionOut]


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    category_id: int
    name: str
    slug: str
    description: str
    base_price: Decimal
    image_path: str | None = Field(exclude=True)
    image_credit: str
    dietary_tags: list[str]
    is_available: bool
    is_featured: bool
    position: int
    modifier_groups: list[GroupOut]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def image_url(self) -> str | None:
        return f"/media/{self.image_path}" if self.image_path else None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    slug: str
    description: str
    position: int
    is_active: bool


class CategoryWithItems(CategoryOut):
    items: list[ItemOut]


class MenuOut(BaseModel):
    categories: list[CategoryWithItems]


class AdminCategoryOut(CategoryOut):
    item_count: int


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)
    position: int = Field(default=0, ge=0, le=10000)
    is_active: bool = True


class CategoryPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    position: int | None = Field(default=None, ge=0, le=10000)
    is_active: bool | None = None


class OptionIn(BaseModel):
    id: int | None = None
    name: str = Field(min_length=1, max_length=80)
    price_delta: Decimal = Field(default=Decimal("0"), ge=0, le=500, decimal_places=2)
    is_default: bool = False
    is_available: bool = True


class GroupIn(BaseModel):
    id: int | None = None
    name: str = Field(min_length=1, max_length=80)
    min_select: int = Field(default=0, ge=0, le=20)
    max_select: int = Field(default=1, ge=1, le=20)
    options: list[OptionIn] = Field(min_length=1, max_length=30)

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.min_select > self.max_select:
            raise ValueError(f"{self.name}: minimum choices cannot exceed maximum")
        if self.min_select > len(self.options):
            raise ValueError(f"{self.name}: requires more choices than it offers")
        if sum(o.is_default for o in self.options) > self.max_select:
            raise ValueError(f"{self.name}: too many default options")
        return self


class ItemIn(BaseModel):
    category_id: int
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    base_price: Decimal = Field(ge=0, le=10000, decimal_places=2)
    dietary_tags: list[str] = Field(default_factory=list, max_length=6)
    is_available: bool = True
    is_featured: bool = False
    position: int = Field(default=0, ge=0, le=10000)
    image_credit: str = Field(default="", max_length=160)
    modifier_groups: list[GroupIn] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def check_tags(self) -> Self:
        unknown = set(self.dietary_tags) - DIETARY_TAGS
        if unknown:
            raise ValueError(f"Unknown dietary tags: {', '.join(sorted(unknown))}")
        return self


class ItemPatch(BaseModel):
    is_available: bool | None = None
    is_featured: bool | None = None
