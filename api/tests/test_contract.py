import json
from pathlib import Path

from app.main import app


ROOT = Path(__file__).resolve().parents[2]
REFERENCE = json.loads((ROOT / "reference-app" / "openapi.json").read_text(encoding="utf-8"))


def _types(schema):
    value = schema.get("type")
    if isinstance(value, list):
        return set(value)
    if value is not None:
        return {value}
    return set().union(*(
        _types(item)
        for item in schema.get("anyOf", schema.get("oneOf", []))
    ))


def _constraint(schema, name):
    if name in schema:
        return schema[name]
    for branch in schema.get("anyOf", schema.get("oneOf", [])):
        if name in branch:
            return branch[name]
    return None


def test_api_paths_methods_ids_parameters_requests_and_responses_match_reference():
    generated = app.openapi()
    assert set(generated["paths"]) == set(REFERENCE["paths"])
    for path, methods in REFERENCE["paths"].items():
        assert set(generated["paths"][path]) == set(methods)
        for method, expected in methods.items():
            actual = generated["paths"][path][method]
            assert actual["operationId"] == expected["operationId"]
            expected_params = {param["name"]: param for param in expected.get("parameters", [])}
            actual_params = {param["name"]: param for param in actual.get("parameters", [])}
            assert set(actual_params) == set(expected_params)
            for name, param in expected_params.items():
                actual_param = actual_params[name]
                assert (actual_param["in"], actual_param.get("required", False)) == (param["in"], param.get("required", False))
                for constraint in ("minimum", "maximum", "default"):
                    assert actual_param["schema"].get(constraint) == param["schema"].get(constraint)
            if "requestBody" in expected:
                expected_schema = expected["requestBody"]["content"]["application/json"]["schema"]
                actual_schema = actual["requestBody"]["content"]["application/json"]["schema"]
                assert actual["requestBody"]["required"] == expected["requestBody"]["required"]
                assert actual_schema["$ref"] == expected_schema["$ref"]
            assert set(actual["responses"]) == set(expected["responses"])
            for status, response in expected["responses"].items():
                if "headers" in response:
                    assert actual["responses"][status]["headers"] == response["headers"]


def test_contract_schemas_match_required_fields_types_and_limits():
    generated = app.openapi()["components"]["schemas"]
    expected = REFERENCE["components"]["schemas"]
    for name in ("Item", "ItemPage", "ItemCreate", "Error"):
        assert set(generated[name].get("required", [])) == set(expected[name].get("required", []))
        for field, expected_prop in expected[name]["properties"].items():
            actual_prop = generated[name]["properties"][field]
            assert _types(actual_prop) == _types(expected_prop)
            for constraint in ("minLength", "maxLength", "minimum", "maximum", "format"):
                if constraint in expected_prop:
                        assert _constraint(actual_prop, constraint) == expected_prop[constraint]
