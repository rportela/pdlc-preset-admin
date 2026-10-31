---
key: REF-3
type: feature
title: Criação de item com validação
---

## Acceptance criteria
```gherkin
Feature: Criação de item com validação

  Scenario Outline: Validação do nome
    Given o formulário de novo item
    When a pessoa envia o nome <nome>
    Then ela vê <mensagem> e continua no formulário

    Examples:
      | nome           | mensagem         |
      | vazio          | "Informe o nome" |
      | só espaços     | "Informe o nome" |
      | 121 caracteres | "Nome muito longo" |

  Scenario: Criação com nome
    Given o formulário de novo item
    When a pessoa envia um nome único
    Then ela vê o detalhe do item criado
```
