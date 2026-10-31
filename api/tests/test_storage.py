import pytest

from app.storage import ItemStore


@pytest.mark.storage
def test_local_store_filters_sorts_and_paginates(tmp_path):
    store = ItemStore(str(tmp_path))
    first = store.create_item("Alpha One", None)
    second = store.create_item("Alpha Two", "details")
    store.create_item("Beta", None)

    result = store.list_items("ALPHA", 1, 1)
    assert result["total"] == 2
    assert result["page"] == 1
    assert result["pageSize"] == 1
    assert result["items"][0]["id"] == second["id"]
    assert store.get_item(first["id"])["name"] == "Alpha One"
    assert store.get_item("missing") is None


@pytest.mark.storage
def test_local_store_keeps_items_after_reopen(tmp_path):
    first_store = ItemStore(str(tmp_path))
    created = first_store.create_item("Saved", None)

    reopened = ItemStore(str(tmp_path))

    assert reopened.get_item(created["id"])["name"] == "Saved"
