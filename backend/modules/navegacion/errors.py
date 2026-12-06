"""Resultados fallidos de consultas espaciales, independientes de HTTP."""


class SpatialNotFound(Exception):
    """La ubicaci?n solicitada no existe."""


class SpatialInvalid(Exception):
    """La referencia existe pero la consulta espacial no es v?lida."""
