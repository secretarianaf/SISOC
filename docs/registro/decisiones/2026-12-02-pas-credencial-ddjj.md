# 2026-12-02 - Credencial del enlace de DDJJ PAS

## Estado

Aceptada en la implementación.

## Contexto

PAS distribuye el formulario individualmente. El enlace ya usa un UUID v4
aleatorio con 122 bits de entropía, asociado a una invitación en la base y
compartido por v1 y v2. SIIS y el padrón de CDI usan tokens firmados de Django
con una vigencia temporal para otros flujos. DataCalle usa UUID en sus rutas y
controla el acceso con los permisos de SISOC.

## Decisión

Mantener el UUID como credencial de la invitación y conservar los enlaces
emitidos. La base controla la revocación, el uso y el vencimiento opcional.
Consumir el enlace al confirmar la presentación completa bajo transacción.

## Consecuencias

La posesión del enlace habilita a completar la DDJJ. Si se comparte o se
registra la URL completa, también se comparte la credencial. Regenerar una
invitación vigente permite reemplazar un enlace expuesto antes de su uso.

## Referencias

- [Contrato de PAS](../../implementaciones/pas.md).
- [Cambio de seguridad](../cambios/2026-T4/2026-12-02-pas-seguridad-ddjj.md).
