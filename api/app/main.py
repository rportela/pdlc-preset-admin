from __future__ import annotations

import os
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import ValidationError

from app.commands.create_item import create_item
from app.models import Error, Item, ItemCreate, ItemPage
from app.queries.items import get_item, list_items
from app.storage import ItemStore

store = ItemStore()
app = FastAPI(title="Preset Admin API", version="1.0.0")

ERROR_RESPONSES = {
    404: {"model": Error, "description": "not_found"},
    415: {"model": Error, "description": "unsupported_media_type"},
    422: {"model": Error, "description": "invalid"},
    500: {"model": Error, "description": "internal"},
}


def error(code: str, message: str, status: int, fields: dict[str, str] | None = None) -> JSONResponse:
    body = {"error": code, "message": message}
    if fields:
        body["fields"] = fields
    return JSONResponse(body, status_code=status)


@app.middleware("http")
async def fail_switch(request: Request, call_next):
    if request.method == "GET" and request.url.path == "/api/items" and request.query_params.get("fail") == "1":
        return error("internal", "Não foi possível carregar os itens.", 500)
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    fields: dict[str, str] = {}
    for issue in exc.errors():
        location = issue.get("loc", ())
        field = str(location[-1]) if location else "body"
        fields.setdefault(field, "Valor inválido.")
    return error("invalid", "Os dados enviados são inválidos.", 422, fields)


@app.exception_handler(ValidationError)
async def pydantic_error(_request: Request, exc: ValidationError):
    fields = {str(issue["loc"][-1]): "Valor inválido." for issue in exc.errors() if issue.get("loc")}
    return error("invalid", "Os dados enviados são inválidos.", 422, fields)


@app.exception_handler(Exception)
async def internal_error(_request: Request, _exc: Exception):
    return error("internal", "Ocorreu um erro interno.", 500)


@app.get("/api/items", operation_id="listItems", response_model=ItemPage, responses={422: ERROR_RESPONSES[422], 500: ERROR_RESPONSES[500]})
def api_list_items(
    q: str | None = Query(default=None),
    page: Annotated[int, Query(ge=1)] = 1,
    pageSize: Annotated[int, Query(ge=1, le=100)] = 20,
    fail: str | None = None,
):
    del fail
    return list_items(store, q, page, pageSize)


@app.post(
    "/api/items",
    operation_id="createItem",
    status_code=201,
    response_model=Item,
    responses={
        201: {"description": "Created; name is stored trimmed and a missing description becomes null.", "headers": {"Location": {"description": "/api/items/{id}", "schema": {"type": "string"}}}},
        415: ERROR_RESPONSES[415],
        422: ERROR_RESPONSES[422],
    },
    openapi_extra={"requestBody": {"required": True, "content": {"application/json": {"schema": {"$ref": "#/components/schemas/ItemCreate"}}}}},
)
async def api_create_item(request: Request):
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type != "application/json":
        return error("unsupported_media_type", "Envie o conteúdo como application/json.", 415)
    try:
        payload = ItemCreate.model_validate_json(await request.body())
    except ValidationError as exc:
        fields: dict[str, str] = {}
        for issue in exc.errors():
            field = str(issue["loc"][-1]) if issue.get("loc") else "body"
            if field == "name":
                message = "Informe o nome" if "missing" in issue["type"] or not str(issue.get("input", "")).strip() else "Nome muito longo"
            elif field == "description":
                message = "Descrição muito longa"
            else:
                field, message = "body", "Envie um objeto JSON válido."
            fields[field] = message
        return error("invalid", "Os dados enviados são inválidos.", 422, fields)
    item = create_item(store, payload.name, payload.description)
    return JSONResponse(item.model_dump(mode="json"), status_code=201, headers={"Location": f"/api/items/{item.id}"})


@app.get("/api/items/{id}", operation_id="getItem", response_model=Item, responses={404: ERROR_RESPONSES[404]})
def api_get_item(id: str):
    item = get_item(store, id)
    if item is None:
        return error("not_found", "Item não encontrado.", 404)
    return item


def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    schema = _original_openapi()
    schema["info"]["description"] = "Every response, errors included, is application/json."
    components = schema.setdefault("components", {}).setdefault("schemas", {})
    components.setdefault("ItemCreate", ItemCreate.model_json_schema())
    components["ItemCreate"]["properties"]["name"].update({"minLength": 1, "maxLength": 120, "description": "Trimmed before validation; 1 to 120 characters."})
    components["ItemCreate"]["required"] = ["name"]
    components["Item"]["properties"]["id"]["description"] = "Opaque"
    components["ItemPage"]["properties"]["total"]["description"] = "Items after the q filter"
    components["Error"]["required"] = ["error", "message"]
    components["Error"]["properties"]["fields"] = {
        "type": "object",
        "additionalProperties": {"type": "string"},
        "description": "Only on 422: the problem of each invalid field (name, description, body, page, pageSize).",
    }
    schema["paths"]["/api/items"]["get"]["parameters"] = [
        {**param, **({"description": "Trimmed; keeps items whose name contains it, case-insensitive. Empty means absent."} if param["name"] == "q" else {})}
        for param in schema["paths"]["/api/items"]["get"]["parameters"]
    ]
    fail_param = next(param for param in schema["paths"]["/api/items"]["get"]["parameters"] if param["name"] == "fail")
    fail_param["description"] = "Exactly 1 answers 500 before any validation; other values are ignored. Exists only to prove the server error is rendered."
    schema["paths"]["/api/items/{id}"]["get"]["responses"].pop("422", None)
    app.openapi_schema = schema
    return schema


_original_openapi = app.openapi
app.openapi = custom_openapi


@app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"], include_in_schema=False)
async def fallback(path: str):
    if path == "api" or path.startswith("api/"):
        return error("not_found", "Rota não encontrada.", 404)
    web_dist = Path(os.environ.get("WEB_DIST", Path(__file__).resolve().parents[2] / "web" / "dist")).resolve()
    requested = (web_dist / path).resolve()
    if web_dist in requested.parents and requested.is_file():
        return FileResponse(requested)
    index = web_dist / "index.html"
    if index.is_file():
        return FileResponse(index)
    return error("not_found", "Aplicação não compilada.", 404)
