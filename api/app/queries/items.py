from app.models import Item, ItemPage
from app.storage import ItemStore


def list_items(store: ItemStore, q: str | None, page: int, page_size: int) -> ItemPage:
    return ItemPage.model_validate(store.list_items(q.strip() if q else None, page, page_size))


def get_item(store: ItemStore, item_id: str) -> Item | None:
    row = store.get_item(item_id)
    return Item.model_validate(row) if row else None
