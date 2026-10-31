---
key: REF-1
type: feature
title: Lista de itens com filtro na URL
---

## Acceptance criteria
```gherkin
Feature: Lista de itens com filtro na URL

  Scenario Outline: Busca na lista
    Given um item criado com um nome único que mistura maiúsculas e minúsculas
    When a pessoa busca por <busca> na lista de itens
    Then ela vê <resultado>

    Examples:
      | busca                     | resultado                              |
      | nome do item em minúsculas | só o item e o termo em ?q= na URL     |
      | termo inexistente          | "Nenhum item encontrado"              |

  Scenario: Filtro mantido ao recarregar
    Given a lista filtrada pelo nome de um item criado
    When a pessoa recarrega a página
    Then ela vê o mesmo termo na URL e no campo "Buscar" e o mesmo item
```
