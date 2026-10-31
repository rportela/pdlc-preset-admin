---
key: REF-2
type: feature
title: Detalhe do item
---

## Acceptance criteria
```gherkin
Feature: Detalhe do item

  Scenario: Detalhe a partir da lista
    Given um item criado e a lista filtrada pelo nome dele
    When a pessoa abre o item
    Then ela vê o detalhe com o nome do item no título

  Scenario: Item inexistente
    Given um endereço de item que não existe
    When a pessoa o abre
    Then ela vê "Item não encontrado"
```
