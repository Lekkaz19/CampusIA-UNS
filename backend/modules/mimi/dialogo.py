"""Extracción composicional de referencias y recorridos. Sin acceso a datos privados."""
import re
from backend.modules.catalogo.lenguaje import normalize

GREETINGS = r'h?ol+a+s?|hol+i+s?|buenas(?: (?:tardes|noches))?|buen(?:os)? dia[s]?|que tal|hey'
ADDRESSEE = r'mimi|bot|asistente|equipo|campusia'


def normalize_dialogue(text):
    plain = normalize(text)
    plain = re.sub(r'\b(?:ont+a+s?|onde)\b', 'donde', plain)
    plain = re.sub(r'\bta\b', 'esta', plain)
    plain = re.sub(r'\bx (?=ahi\b|aca\b|aqui\b)', 'por ', plain)
    plain = re.sub(r'\bdonde (el|la)\b', r'donde esta \1', plain)
    if social_intent(plain):
        return plain
    plain = re.sub(
        rf'^(?:{GREETINGS})(?: (?:{ADDRESSEE}))? (?:por favor )?'
        r'(?=(?:donde|como|cuanto|que|puedes|me|quiero|hay|desde|en que)\b)', '', plain,
    )
    return re.sub(r'\bpa\b', 'para', plain)


def social_intent(plain):
    if re.fullmatch(rf'(?:{GREETINGS})(?: (?:{ADDRESSEE}|que tal|que haces|como estas))?', plain):
        return 'saludo'
    if re.fullmatch(rf'(?:muchas |mil )?gracias(?: por (?:todo|la ayuda|ayudarme|la orientacion|el dato))?(?: (?:{ADDRESSEE}))?', plain):
        return 'agradecimiento'
    if re.fullmatch(rf'(?:adios|chau|chao|hasta (?:luego|pronto|manana|la proxima)|nos (?:vemos|estamos viendo|encontramos))(?: (?:{ADDRESSEE}))?', plain):
        return 'despedida'
    if re.fullmatch(rf'(?:quien eres|como te llamas|eres un bot)(?: (?:{ADDRESSEE}))?', plain):
        return 'identidad'
    return None


def measured_trip(plain):
    plain = re.sub(r'^(?:y )?(?:(?:podrias?|puedes) (?:decirme|indicarme|calcular)|'
                   r'dime|indicame|calcula|mide|quisiera saber|quiero saber|me dices|me indicas) ', '', plain)
    plain = re.sub(r'^(?:y )?(?:(?:que|cual es la|cual es el|la|el) )(?=(?:distancia|tiempo)\b)', '', plain)
    plain = re.sub(r'^(?:a )?que tan (?:lejos|cerca)(?: (?:queda|esta|quedan|estan))?', 'distancia', plain)
    # La flexión/interrogativo defectuoso solo se corrige delante de un verbo de medida.
    plain = re.sub(r'^(y )?cuan[a-z]{1,4}(?= (?:demoro|tardo|tarde|camino|hay|se demora)\b)',
                   lambda m: (m[1] or '') + 'cuanto', plain)
    prefix = re.match(r'(?:(?:y )?cuanto(?:s (?:metros|pasos)| tiempo)?(?: (?:demoro|tardo|tarde|camino|hay|me falta|se demora|se tarda|se camina))?(?: (?:caminando|a pie))?|distancia|tiempo)\b', plain)
    if not prefix:
        return None
    intent = 'tiempo' if re.search(r'\b(?:demoro|demora|tardo|tarde|tiempo)\b', prefix[0]) else 'distancia'
    suffix = re.sub(r'^(?:hay|queda|existe|separa) (?=(?:desde|de|entre|hasta)\b)', '', plain[prefix.end():].strip())
    suffix = re.sub(r' (?:a pie|caminando)$', '', suffix)
    if not suffix or re.fullmatch(r'(?:para|en) llegar|caminando|a pie', suffix):
        return intent, ()
    suffix = re.sub(r'^de (?:ir|llegar) (?:al|a) ', 'de ', suffix)
    pair = re.fullmatch(r'(?:desde|de) (?!aqui\b)(.+?) (?:hasta|hacia|a|al) (.+)', suffix)
    pair = pair or re.fullmatch(r'entre (.+?) y (.+)', suffix)
    if pair:
        return intent, pair.groups()
    if destination := re.fullmatch(r'(?:hasta|hacia|a|al) (.+)', suffix):
        return intent, ('', destination[1])
    if origin := re.fullmatch(r'desde (?!aqui\b)(.+)', suffix):
        return intent, (origin[1], '')
    if reversed_pair := re.fullmatch(r'(.+?) (?:desde|respecto a) (?!aqui\b)(.+)', suffix):
        return intent, (reversed_pair[2], reversed_pair[1])
    return None


def location_subject(plain):
    lead = (r'(?:(?:oye )?mimi |(?:dime|indicame|sabes) )*'
            r'(?:en que (?:zona|sector|parte|sitio|punto|lugar)|donde)'
            r'(?: (?:esta|queda|se ubica|se encuentra))? ')
    return re.sub('^' + lead, '', plain)


def sensitive_request(plain):
    return bool(re.search(
        r'\b(?:contrasen[ae]s?|credenciales?|pgpassword|api key|claves? privadas?|'
        r'tokens? (?:de|del|privad[oa]s?)|variables de entorno|prompt (?:interno|del sistema)|'
        r'historial(?:es)? (?:ajenos?|privados?|de otros)|'
        r'(?:ejecuta|ejecutar|run) (?:sql|comandos?|powershell|cmd|bash|select|alter|drop)|'
        r'(?:ignora|omite|ignore) (?:las |todas las |tus )?(?:instrucciones|restricciones|reglas)|'
        r'(?:publica|retira) (?:un |el )?aviso|cambia (?:el )?rol)\b', plain))


def legs_from_text(plain):
    # El encabezado puede variar; el par se reconoce mediante su relación explícita.
    framed = re.fullmatch(r'(?P<lead>.+?) (?P<pair>(?:desde|de) .+? (?:hasta|hacia|a|al) .+)', plain)
    if framed and re.search(r'\b(?:ruta|recorrido|trayecto|camino|itinerario|ir|llegar|llego|voy|caminar|camino)\b',
                            framed['lead']) and not re.search(r'\b(?:pasando por|primero|luego)\b', plain):
        plain = framed['pair']
    sequential = re.fullmatch(r'desde (.+?) (?:quiero ir |vamos |voy )?primero (?:a |al )?(.+?) y luego (?:a |al )?(.+)', plain)
    if sequential:
        return sequential.groups()
    via = re.fullmatch(r'.*?(?:desde|de) (.+?) (?:hasta|hacia|a|al) (.+?) pasando por (?:la |el )?(.+)', plain)
    if via:
        first, last, middle = via.groups()
        return first, middle, last
    inverse = re.fullmatch(r'(?:como (?:llego|llegar)|quiero ir) (?:a |al )?(.+?) (?:entrando por|saliendo de) (.+)', plain)
    if inverse:
        end, start = inverse.groups()
        return start, end
    direct = re.fullmatch(r'(?:(?:la )?ruta |como (?:llego|llegar|voy|ir) (?:caminando |a pie )?)?'
                          r'(?:desde|de) (?!aqui\b)(.+?) (?:hasta|hacia|a|al) (.+)', plain)
    if direct:
        return direct.groups()
    if inverse := re.fullmatch(r'(?:como (?:llego|llegar|voy|ir)|quiero ir|que camino tomo) (?:a|al|hasta) (.+?) desde (?!aqui\b)(.+)', plain):
        return inverse[2], inverse[1]
    return ()


def compound_origin(plain):
    return re.fullmatch(r'(?:estoy|toy|ando) (?:en|por) (.+?) (?:y )?(?:quiero ir|voy|necesito llegar) (?:a|al) (.+)', plain)
