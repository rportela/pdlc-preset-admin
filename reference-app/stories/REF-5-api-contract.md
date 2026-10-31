---
key: REF-5
type: feature
title: Contrato da API de itens
---

## Acceptance criteria
```gherkin
Feature: Contrato da API de itens

  Scenario Outline: Status do contrato
    Given a API da aplicação de referência
    When o cliente faz <requisição>
    Then recebe <status> em JSON com <corpo>

    Examples:
      | requisição                                 | status | corpo                                         |
      | GET /api/items?q=a                         | 200    | items e total                                 |
      | GET /api/items?q=                          | 200    | items e total iguais aos de sem q             |
      | GET /api/items?pageSize=1                  | 200    | pageSize 1                                    |
      | GET /api/items?pageSize=100                | 200    | pageSize 100                                  |
      | GET /api/items?pageSize=0                  | 422    | error invalid e fields.pageSize               |
      | GET /api/items?pageSize=101                | 422    | error invalid e fields.pageSize               |
      | GET /api/items?page=0                      | 422    | error invalid e fields.page                   |
      | GET /api/items?page=abc                    | 422    | error invalid e fields.page                   |
      | GET /api/items?page=1.5                    | 422    | error invalid e fields.page                   |
      | GET /api/items?page=999                    | 200    | items vazio, page 999 e total                 |
      | GET /api/items/inexistente                 | 404    | error not_found                               |
      | GET /api/nada                              | 404    | error not_found                               |
      | POST /api/items com nome                   | 201    | id e cabeçalho Location /api/items/{id}       |
      | POST /api/items com nome de 120            | 201    | id                                            |
      | POST /api/items com nome entre espaços     | 201    | name aparado                                  |
      | POST /api/items com descrição de 1000      | 201    | description com 1000 caracteres               |
      | POST /api/items sem nome                   | 422    | error invalid e fields.name                   |
      | POST /api/items com nome de espaços        | 422    | error invalid e fields.name                   |
      | POST /api/items com nome de 121            | 422    | error invalid e fields.name                   |
      | POST /api/items com descrição de 1001      | 422    | error invalid e fields.description            |
      | POST /api/items com JSON malformado        | 422    | error invalid e fields.body                   |
      | POST /api/items com corpo que não é objeto | 422    | error invalid e fields.body                   |
      | POST /api/items em text/plain              | 415    | error unsupported_media_type                  |
      | GET /api/items?fail=1                      | 500    | error internal                                |
      | GET /api/items?fail=1&pageSize=101         | 500    | error internal                                |
      | GET /api/items?fail=0                      | 200    | items e total                                 |

  Scenario: Lista paginada e ordenada
    Given três itens criados com o mesmo termo no nome
    When o cliente pede a lista filtrada pelo termo em maiúsculas com pageSize 2
    Then recebe total 3, page 1, pageSize 2 e os dois primeiros dos três na ordem do mais recente, com empate pelo menor id

  Scenario: Padrões da lista
    Given a API da aplicação de referência
    When o cliente pede a lista sem page nem pageSize
    Then recebe page 1 e pageSize 20

  Scenario: Item criado sem descrição
    Given a API da aplicação de referência
    When o cliente cria um item só com nome
    Then recebe o item com description null
```
