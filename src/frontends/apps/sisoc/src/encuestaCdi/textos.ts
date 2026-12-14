/**
 * Textos del formulario 210SatisfaccionCDI (especificación v1.3, sección 7.8).
 * El aviso de privacidad describe los datos que efectivamente recibe esta versión.
 * Mantener el trato de "usted".
 */
export const TEXTOS = {
  titulo: "Encuesta de satisfacción de familias",
  volanta: "Centros de Desarrollo Infantil",
  presentacion:
    "Queremos conocer su opinión sobre el Centro de Desarrollo Infantil al que asiste su hijo. Responder es voluntario. No le pedimos iniciar sesión, ni su nombre o documento. Responder le llevará unos 5 minutos. Sus respuestas nos ayudan a mejorar los centros. Muchas gracias.",
  privacidadTitulo: "Cómo cuidamos sus datos",
  privacidad:
    "La Secretaría Nacional de Niñez, Adolescencia y Familia usa las respuestas para conocer la opinión de las familias y mejorar los centros. La encuesta registra el centro y la sala que usted elige. Para limitar envíos repetidos, guardamos por tiempo limitado un código generado a partir de su dirección IP, no la dirección IP en texto. Solo los equipos autorizados pueden consultar las respuestas individuales.",
  comenzar: "Comenzar",
  // T-03
  ayudaProvincia: "Elija la provincia",
  ayudaDepartamento: "Elija el departamento",
  ayudaInstitucion: "Escriba o elija el nombre del centro",
  ayudaSala: "Elija la sala de su hijo",
  // T-04
  instruccion:
    "Para cada pregunta, elija la opción que mejor describe lo que pasa en el centro: Nunca, Casi nunca, A veces, Casi siempre o Siempre. No hay respuestas correctas ni incorrectas.",
  enviar: "Enviar",
  // T-06
  agradecimiento: (codigo: string) =>
    `¡Muchas gracias por responder! Su opinión ya fue registrada y nos ayuda a mejorar el centro al que asiste su hijo. Código de comprobante: ${codigo}. Ya puede cerrar esta página.`,
  // T-07
  faltan:
    'Faltan algunas respuestas. Por favor, complete las preguntas marcadas y vuelva a tocar "Enviar". Sus respuestas no se perdieron.',
  elijaUnaOpcion: "Elija una opción",
  // T-08
  captcha: 'No pudimos confirmar el envío. Por favor, vuelva a tocar "Enviar". Sus respuestas no se perdieron.',
  // T-09
  limite:
    "Desde esta conexión ya se enviaron muchas encuestas hoy. Por favor, intente más tarde o desde otra conexión (por ejemplo, con los datos móviles de su teléfono). Sus respuestas no se perdieron mientras no cierre esta página.",
  // T-10
  vencida:
    'La página estuvo abierta mucho tiempo y ya no se puede enviar. Toque "Volver a cargar" para responder la encuesta nuevamente.',
  volverACargar: "Volver a cargar",
  // T-11
  yaEnviada: "Esta encuesta ya fue enviada. ¡Muchas gracias por su opinión!",
  // T-12
  centroNoDisponible:
    "El centro que eligió ya no está disponible en la encuesta. Por favor, revise la provincia y el departamento y vuelva a elegir el centro. Sus demás respuestas no se perdieron.",
  // T-13
  centroNoCoincide:
    "Hubo un problema con el centro elegido. Por favor, vuelva a elegir la provincia, el departamento y el centro. Sus demás respuestas no se perdieron.",
  // T-14
  sinConexion:
    'No hay conexión a internet. Sus respuestas siguen en esta página: cuando vuelva la conexión, toque "Enviar".',
  // T-15
  noDisponible: "La encuesta no está disponible en este momento. Por favor, intente más tarde. Disculpe las molestias.",
  // T-16 (enlace mal escrito) lo muestra Django:
  // views_encuesta_satisfaccion.EncuestaEnlaceInvalidoView.
} as const;
