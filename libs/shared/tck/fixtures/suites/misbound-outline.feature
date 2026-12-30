Feature: An outline bound from its first row

  Scenario Outline: a <flavour> provider
    Given a <flavour> provider

    Examples:
      | flavour     |
      | stable      |
      | unavailable |
