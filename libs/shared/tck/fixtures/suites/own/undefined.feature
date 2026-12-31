Feature: Own tests

  Scenario: an own scenario with a step nobody defines
    Given a stable provider
    Then a step nobody has defined

  Scenario: an own scenario beside it
    Given a stable provider
