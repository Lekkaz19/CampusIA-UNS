from backend.modules.catalogo.lenguaje import interpret, query_forms, token_score


def test_intents_and_context_without_inference():
    query = interpret("Estoy en la puerta principal, ¿cómo llego a enfermería?")
    assert query.intent == "ruta"
    assert query.origin == "la puerta principal"
    assert ("enfermeria",) in query.terms

    follow_up = interpret("¿Y cómo llego desde aquí?")
    assert follow_up.intent == "ruta"
    assert follow_up.contextual
    assert follow_up.origin is None
    assert interpret("¿Hay algún aviso por acá?").intent == "avisos"
    assert interpret("¿Cuánto demoro caminando?").intent == "tiempo"
    assert interpret("¿Dónde está mi salón?").contextual


def test_normalization_and_fuzzy_score():
    assert ("biblioteca",) in query_forms("Oe, ¿dónde queda la biblio?")
    assert ("comedor",) in query_forms("¿Dónde puedo almorsar?")
    assert ("episi",) in query_forms("ing sistemas")
    assert token_score("biblitoeca", "biblioteca") > token_score("biblioteca", "laboratorio")
