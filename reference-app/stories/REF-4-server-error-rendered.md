---
key: REF-4
type: feature
title: Erro do servidor renderizado
---

## Acceptance criteria
```gherkin
Feature: Erro do servidor renderizado

  Scenario: Erro ao carregar a lista
    Given o servidor falha ao listar os itens
    When a pessoa abre a lista
    Then ela vê um alerta "Não foi possível carregar os itens"
```
