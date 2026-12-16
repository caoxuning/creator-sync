from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.schemas import Input, NUL_FREE_PATTERN

CatalogName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100, pattern=NUL_FREE_PATTERN)]
CatalogDescription = Annotated[str, StringConstraints(max_length=2000, pattern=NUL_FREE_PATTERN)]
Guidelines = Annotated[str, StringConstraints(max_length=4000, pattern=NUL_FREE_PATTERN)]
Code = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=1, max_length=64, pattern=NUL_FREE_PATTERN)]
Revision = Annotated[int, Field(strict=True, ge=1)]


class CatalogInput(Input):
    @model_validator(mode="before")
    @classmethod
    def reject_nuls(cls, data):
        def check(value):
            if isinstance(value, str) and "\x00" in value:
                raise ValueError("Text must not contain U+0000")
            if isinstance(value, dict):
                for nested in value.values():
                    check(nested)
            if isinstance(value, list):
                for nested in value:
                    check(nested)
        check(data)
        return data

    @model_validator(mode="after")
    def no_explicit_nulls(self):
        for field in self.model_fields_set - {"category_id", "product_id", "sku_id"}:
            if getattr(self, field) is None:
                raise ValueError("Field must not be null")
        return self


class BrandInput(CatalogInput):
    name: CatalogName
    description: CatalogDescription = ""
    guidelines: Guidelines = ""


class BrandUpdate(CatalogInput):
    version: Revision
    name: CatalogName | None = None
    description: CatalogDescription | None = None
    guidelines: Guidelines | None = None
    archived: bool | None = None


class CategoryInput(CatalogInput):
    name: CatalogName


class ProductInput(CatalogInput):
    name: CatalogName
    brand_id: UUID
    category_id: UUID | None = None
    description: CatalogDescription = ""


class ProductUpdate(CatalogInput):
    version: Revision
    name: CatalogName | None = None
    category_id: UUID | None = None
    description: CatalogDescription | None = None
    archived: bool | None = None


class Parameter(CatalogInput):
    key: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=NUL_FREE_PATTERN)]
    value: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300, pattern=NUL_FREE_PATTERN)]
    unit: Annotated[str, StringConstraints(strip_whitespace=True, max_length=30, pattern=NUL_FREE_PATTERN)] = ""


class ParametersInput(CatalogInput):
    @field_validator("parameters", check_fields=False)
    @classmethod
    def distinct_keys(cls, value):
        if value is not None and len({p.key.casefold() for p in value}) != len(value):
            raise ValueError("Parameter keys must be unique")
        return value

    @field_validator("code", check_fields=False)
    @classmethod
    def normalized_code_length(cls, value):
        if value is not None and len(value) > 64:
            raise ValueError("SKU code is too long")
        return value


class SkuInput(ParametersInput):
    code: Code
    name: CatalogName
    parameters: list[Parameter] = Field(default_factory=list, max_length=30)


class SkuUpdate(ParametersInput):
    version: Revision
    code: Code | None = None
    name: CatalogName | None = None
    parameters: list[Parameter] | None = Field(default=None, max_length=30)


class MediaInput(CatalogInput):
    brand_id: UUID
    product_id: UUID | None = None
    sku_id: UUID | None = None

    @model_validator(mode="after")
    def sku_needs_product(self):
        if self.sku_id and not self.product_id:
            raise ValueError("SKU requires a product")
        return self


class CatalogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    created_at: datetime


class BrandOut(CatalogOut):
    name: str
    description: str
    guidelines: str
    archived: bool
    version: int
    updated_at: datetime


class CategoryOut(CatalogOut):
    name: str


class ProductOut(CatalogOut):
    brand_id: UUID
    category_id: UUID | None
    name: str
    description: str
    archived: bool
    version: int
    updated_at: datetime
    sku_count: int


class ProductPage(BaseModel):
    items: list[ProductOut]
    total: int


class SkuOut(CatalogOut):
    product_id: UUID
    code: str
    name: str
    parameters: list[Parameter]
    version: int
    updated_at: datetime


class MediaOut(CatalogOut):
    brand_id: UUID
    product_id: UUID | None
    sku_id: UUID | None
    uploaded_by: UUID
    filename: str
    mime_type: str
    size: int
    width: int
    height: int
    content_url: str


class MediaEffectivityUpdate(CatalogInput):
    version: Revision
    effective: bool


class MediaEffectivityOut(BaseModel):
    media_id: UUID
    effective: bool
    version: int


class CurrentSourcesOut(BaseModel):
    brand: BrandOut
    product: ProductOut
    sku: SkuOut | None
    media: list[MediaOut]


class CatalogRelationOut(BaseModel):
    id: UUID
    title: str
    status: str
    href: str


class CatalogRelationsOut(BaseModel):
    plans: list[CatalogRelationOut]
    projects: list[CatalogRelationOut]
    results: list[CatalogRelationOut]
