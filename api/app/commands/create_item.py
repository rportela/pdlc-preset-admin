from app.models import Item
from app.storage import ItemStore


def create_item(store: ItemStore, name: str, description: str | None) -> Item:
    return Item.model_validate(store.create_item(name.strip(), description))
