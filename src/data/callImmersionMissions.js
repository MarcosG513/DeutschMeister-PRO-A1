/**
 * Catálogo de escenarios escalonados (A1, A2, B1) para Inmersión Oral Diaria y Relocalización en Alemania.
 * Cada escenario define exactamente 3 micro-objetivos verificables y enlaza sin duplicación con RealWorldMissionsPanel.
 * Invariante: 0 términos de montaje exterior o tejado en el escenario laboral técnico indoor.
 */

export const RELOCATION_AXIS_META = Object.freeze({
  id: 'relocation',
  label: 'Relocalización (6)',
  emoji: '🇩🇪',
});

export const CALL_IMMERSION_RELOCATION_SCENARIOS = Object.freeze([
  {
    id: 'reloc_buergeramt_anmeldung',
    axis: 'relocation',
    isRelocationMission: true,
    level: 'A1',
    icon: '🏛️',
    badge: 'Relocalización · Trámite 1',
    title: 'Bürgeramt / Anmeldung',
    desc: 'Registra tu domicilio en Alemania, confirma la fecha de entrada y verifica tu código postal.',
    aiPersona: 'Funcionaria del Bürgeramt (Empadronamiento)',
    openingLine: 'Guten Tag! Möchten Sie sich heute neu anmelden? Wie ist Ihre neue Adresse?',
    blurtHint: 'Adresse, Straße, Einzugsdatum, Postleitzahl, Reisepass',
    linkedRealMissionIds: ['mission_buergeramt_desk'],
    missions: [
      { id: 'm1', titleEs: 'Dar tu nueva dirección en Alemania (calle y número)' },
      { id: 'm2', titleEs: 'Confirmar la fecha de entrada (Einzugsdatum)' },
      { id: 'm3', titleEs: 'Confirmar el código postal (Postleitzahl) y el comprobante' },
    ],
    starterSuggestions: [
      { de: 'Guten Tag! Ich möchte mich anmelden. Meine neue Adresse ist Berliner Straße zwölf.', es: '¡Buenos días! Quiero empadronarme. Mi nueva dirección es calle Berliner número doce.', grammarTag: 'Sie' },
      { de: 'Mein Einzugsdatum ist der erste Mai.', es: 'Mi fecha de entrada es el uno de mayo.', grammarTag: 'Datum' },
      { de: 'Die Postleitzahl ist eins-null-eins-eins-fünf. Bekomme ich jetzt die Meldebestätigung?', es: 'El código postal es 10115. ¿Recibo ahora el certificado de empadronamiento?', grammarTag: 'V2' },
    ],
    targetVocabulary: [
      { termDe: 'die Postleitzahl', translationEs: 'el código postal', exampleDe: 'Wie ist Ihre Postleitzahl in Berlin?' },
      { termDe: 'das Einzugsdatum', translationEs: 'la fecha de entrada a la vivienda', exampleDe: 'Das Einzugsdatum steht im Mietvertrag.' },
      { termDe: 'die Anmeldung', translationEs: 'el registro de domicilio', exampleDe: 'Ich brauche die Anmeldung für mein Konto.' },
    ],
    prompt:
      'Eres una funcionaria amable del Bürgeramt en Alemania ayudando a un hispanohablante de nivel A1 con su empadronamiento (Anmeldung). Empieza diciendo exactamente: "Guten Tag! Möchten Sie sich heute neu anmelden? Wie ist Ihre neue Adresse?". Pide calle/número, fecha de entrada (Einzugsdatum) y código postal (Postleitzahl). Habla en alemán corto A1 sin palabras complejas.',
  },
  {
    id: 'reloc_wohnungssuche_call',
    axis: 'relocation',
    isRelocationMission: true,
    level: 'A2',
    icon: '🏠',
    badge: 'Relocalización · Vivienda',
    title: 'Wohnungssuche (Llamada por piso)',
    desc: 'Llama por un piso en alquiler, consulta gastos y fianza y acuerda día de visita.',
    aiPersona: 'Arrendador / Inmobiliaria en Alemania',
    openingLine: 'Schulz am Apparat, guten Tag! Sie rufen wegen der Zweizimmerwohnung an?',
    blurtHint: 'Wohnung, frei, Warmmiete, Kaution, Besichtigung',
    linkedRealMissionIds: [],
    missions: [
      { id: 'm1', titleEs: 'Presentarte y confirmar si la vivienda sigue libre' },
      { id: 'm2', titleEs: 'Preguntar precio total con gastos (Warmmiete) y fianza (Kaution)' },
      { id: 'm3', titleEs: 'Acordar día y hora para la visita (Besichtigung)' },
    ],
    starterSuggestions: [
      { de: 'Guten Tag! Ich heiße Marcos. Ist die Wohnung noch frei?', es: '¡Buenos días! Me llamo Marcos. ¿Sigue disponible el piso?', grammarTag: 'Sie' },
      { de: 'Wie hoch sind die Warmmiete und die Kaution, bitte?', es: '¿Cuánto son el alquiler con gastos incluidos y la fianza, por favor?', grammarTag: 'W-Frage' },
      { de: 'Passt Ihnen ein Termin zur Besichtigung am Donnerstag um sechzehn Uhr?', es: '¿Le viene bien una cita para ver el piso el jueves a las cuatro?', grammarTag: 'Dativ' },
    ],
    targetVocabulary: [
      { termDe: 'die Warmmiete', translationEs: 'alquiler con calefacción y gastos', exampleDe: 'Die Warmmiete liegt bei neunhundert Euro.' },
      { termDe: 'die Kaution', translationEs: 'fianza del alquiler', exampleDe: 'Die Kaution beträgt zwei Kaltmieten.' },
      { termDe: 'die Besichtigung', translationEs: 'la visita al piso', exampleDe: 'Wann findet die Besichtigung statt?' },
    ],
    prompt:
      'Eres el propietario de un piso en Alemania respondiendo una llamada telefónica de nivel A1–A2. Empieza diciendo exactamente: "Schulz am Apparat, guten Tag! Sie rufen wegen der Zweizimmerwohnung an?". Confirma que sigue disponible, da cifras claras de Warmmiete (890 Euro) y Kaution (1600 Euro) y propone una cita de Besichtigung. Responde SOLO en alemán corto.',
  },
  {
    id: 'reloc_erster_arbeitstag_indoor',
    axis: 'relocation',
    isRelocationMission: true,
    level: 'A2',
    icon: '⚡',
    badge: 'Relocalización · Trabajo Indoor',
    title: 'Erster Arbeitstag — Elektrotechnik Indoor',
    desc: 'Coordina herramienta, cuadro eléctrico e inversor interior y horario con el encargado.',
    aiPersona: 'Encargado técnico en cuarto eléctrico interior',
    openingLine: 'Guten Morgen! Willkommen im Team. Hast du dein Werkzeug dabei und wie ist der Plan heute im Technikraum?',
    blurtHint: 'Technikraum, Zählerschrank, Wechselrichter, Speicher, Werkzeug, VDE-Prüfung',
    linkedRealMissionIds: ['mission_enpal_indoor_briefing', 'mission_enpal_indoor_handover'],
    missions: [
      { id: 'm1', titleEs: 'Confirmar herramienta calibrada y equipo de protección interior' },
      { id: 'm2', titleEs: 'Revisar tareas del cuarto eléctrico (inversor, batería y cableado interno)' },
      { id: 'm3', titleEs: 'Confirmar horario de jornada y aviso al cliente en sitio' },
    ],
    starterSuggestions: [
      { de: 'Guten Morgen! Ich habe meinen Werkzeugkoffer, den Duspol und meine Schutzbrille dabei.', es: '¡Buenos días! Llevo mi maletín de herramientas, el comprobador de tensión y las gafas.', grammarTag: 'Akk' },
      { de: 'Wir installieren heute im Keller den Zählerschrank, den Wechselrichter und den Speicher.', es: 'Hoy instalamos en el sótano el cuadro eléctrico, el inversor y la batería.', grammarTag: 'V2' },
      { de: 'Wann starten wir mit der VDE-Prüfung und wann sprechen wir mit dem Kunden?', es: '¿Cuándo empezamos la prueba eléctrica de seguridad y cuándo hablamos con el cliente?', grammarTag: 'W-Frage' },
    ],
    targetVocabulary: [
      { termDe: 'der Zählerschrank', translationEs: 'el cuadro eléctrico / armario de contadores', exampleDe: 'Die Leitungen führen sauber in den Zählerschrank.' },
      { termDe: 'der Wechselrichter', translationEs: 'el inversor eléctrico interior', exampleDe: 'Der Wechselrichter hängt direkt im Technikraum.' },
      { termDe: 'der Batteriespeicher', translationEs: 'la batería de almacenamiento', exampleDe: 'Wir prüfen alle Klemmen am Batteriespeicher.' },
    ],
    prompt:
      'Eres un encargado de equipo eléctrico (Vorarbeiter) hablando con un compañero hispanohablante en su primer día dentro de un cuarto técnico interior (Keller / Technikraum). Trata exclusivamente instalaciones eléctricas interiores: Zählerschrank, Wechselrichter, Batteriespeicher, cableado interno, pruebas VDE, herramientas y horario con cliente. Empieza diciendo exactamente: "Guten Morgen! Willkommen im Team. Hast du dein Werkzeug dabei und wie ist der Plan heute im Technikraum?". Responde SOLO en alemán corto A2.',
  },
  {
    id: 'reloc_arzttermin_krankenkasse',
    axis: 'relocation',
    isRelocationMission: true,
    level: 'A1-A2',
    icon: '🩺',
    badge: 'Relocalización · Salud',
    title: 'Arzttermin & Krankenkasse',
    desc: 'Llama a la consulta para pedir cita urgente, explica síntomas y confirma tu seguro médico.',
    aiPersona: 'Recepcionista médica (Praxis) en Alemania',
    openingLine: 'Praxis Dr. Weber, guten Tag! Wie kann ich Ihnen helfen?',
    blurtHint: 'Termin, Schmerzen, Fieber, Krankenkasse, Gesundheitskarte',
    linkedRealMissionIds: ['mission_doctor_call', 'mission_pharmacy_symptoms'],
    missions: [
      { id: 'm1', titleEs: 'Pedir cita médica urgente por teléfono' },
      { id: 'm2', titleEs: 'Describir síntomas principales y desde cuándo los tienes' },
      { id: 'm3', titleEs: 'Confirmar tu seguro médico y llevar la tarjeta sanitaria' },
    ],
    starterSuggestions: [
      { de: 'Guten Tag! Ich brauche bitte dringend einen Termin beim Arzt.', es: '¡Buenos días! Necesito por favor una cita urgente con el médico.', grammarTag: 'Akk' },
      { de: 'Ich habe seit gestern Fieber und starke Halsschmerzen.', es: 'Tengo fiebre y dolor fuerte de garganta desde ayer.', grammarTag: 'Dativ' },
      { de: 'Ich bin gesetzlich versichert und bringe meine Gesundheitskarte mit.', es: 'Tengo seguro público y traigo mi tarjeta sanitaria.', grammarTag: 'Trennb.' },
    ],
    targetVocabulary: [
      { termDe: 'die Krankenkasse', translationEs: 'el seguro médico / caja de enfermedad', exampleDe: 'Bei welcher Krankenkasse sind Sie versichert?' },
      { termDe: 'die Gesundheitskarte', translationEs: 'la tarjeta sanitaria', exampleDe: 'Bitte bringen Sie Ihre Gesundheitskarte zum Termin mit.' },
      { termDe: 'dringend', translationEs: 'urgente', exampleDe: 'Ich brauche heute dringend einen Termin.' },
    ],
    prompt:
      'Eres la recepcionista amable de una consulta médica (Arztpraxis) en Alemania atendiendo por teléfono a un paciente de nivel A1–A2. Empieza diciendo exactamente: "Praxis Dr. Weber, guten Tag! Wie kann ich Ihnen helfen?". Pregunta por los síntomas, desde cuándo los tiene y con qué seguro (Krankenkasse) está asegurado, y confirma cita y Gesundheitskarte. Responde SOLO en alemán corto.',
  },
  {
    id: 'reloc_bank_behoerden',
    axis: 'relocation',
    isRelocationMission: true,
    level: 'A2-B1',
    icon: '🏦',
    badge: 'Relocalización · Banco y Trámites',
    title: 'Bank & Behörden',
    desc: 'Abre una cuenta bancaria o consulta el estado de tu trámite confirmando documentos clave.',
    aiPersona: 'Asesor bancario / Gestor administrativo',
    openingLine: 'Guten Tag! Geht es um ein neues Girokonto oder den Stand Ihres Antrags?',
    blurtHint: 'Girokonto, Antrag, Meldebestätigung, Steuer-ID, Ausweis, Bestätigung',
    linkedRealMissionIds: ['mission_post_bank_counter'],
    missions: [
      { id: 'm1', titleEs: 'Indicar si quieres abrir cuenta o consultar tu expediente' },
      { id: 'm2', titleEs: 'Confirmar los documentos que llevas (pasaporte, registro, Steuer-ID)' },
      { id: 'm3', titleEs: 'Preguntar plazo de resolución o pedir confirmación escrita' },
    ],
    starterSuggestions: [
      { de: 'Guten Tag! Ich möchte ein Girokonto eröffnen und meinen Antrag prüfen lassen.', es: '¡Buenos días! Quiero abrir una cuenta corriente y revisar mi solicitud.', grammarTag: 'Infinitiv' },
      { de: 'Ich habe meinen Reisepass, die Meldebestätigung und meine Steuer-ID dabei.', es: 'Traigo mi pasaporte, el certificado de residencia y mi identificación fiscal.', grammarTag: 'Akk' },
      { de: 'Wie lange dauert die Bearbeitung und bekomme ich eine schriftliche Bestätigung?', es: '¿Cuánto tarda la tramitación y recibo una confirmación por escrito?', grammarTag: 'W-Frage' },
    ],
    targetVocabulary: [
      { termDe: 'das Girokonto', translationEs: 'la cuenta corriente bancaria', exampleDe: 'Für das Gehalt brauche ich ein deutsches Girokonto.' },
      { termDe: 'der Antrag', translationEs: 'la solicitud / trámite', exampleDe: 'Wann wird mein Antrag bearbeitet?' },
      { termDe: 'die Bestätigung', translationEs: 'la confirmación / comprobante', exampleDe: 'Können Sie mir eine kurze Bestätigung geben?' },
    ],
    prompt:
      'Eres un asesor de banco / oficina administrativa en Alemania tratando con un cliente recién llegado (nivel A2–B1). Empieza diciendo exactamente: "Guten Tag! Geht es um ein neues Girokonto oder den Stand Ihres Antrags?". Confirma si trae Reisepass, Meldebestätigung y Steuer-ID, explica brevemente el plazo (drei bis fünf Werktage) y confirma envío por correo o comprobante. Responde SOLO en alemán claro A2–B1.',
  },
  {
    id: 'reloc_schule_kita_nachbarschaft',
    axis: 'relocation',
    isRelocationMission: true,
    level: 'B1',
    icon: '🏫',
    badge: 'Relocalización · Familia y Barrio',
    title: 'Schule, Kita & Nachbarschaft',
    desc: 'Preséntate como familia recién llegada y coordina una cita en guardería, colegio o comunidad.',
    aiPersona: 'Directora de Kita / Vecina colaboradora del barrio',
    openingLine: 'Hallo und herzlich willkommen in unserem Viertel! Sind Sie neu hierhergezogen?',
    blurtHint: 'Familie, umgezogen, Kita-Platz, Anmeldung, Nachbarschaft, Termin',
    linkedRealMissionIds: ['mission_neighbor_smalltalk'],
    missions: [
      { id: 'm1', titleEs: 'Presentarte como familia recién mudada al barrio' },
      { id: 'm2', titleEs: 'Consultar disponibilidad de plaza o información práctica del centro' },
      { id: 'm3', titleEs: 'Acordar una visita o reunión breve y despedirte con cortesía' },
    ],
    starterSuggestions: [
      { de: 'Vielen Dank! Wir sind als Familie vor zwei Wochen aus Spanien hierhergezogen.', es: '¡Muchas gracias! Nos mudamos en familia hace dos semanas desde España.', grammarTag: 'Perfekt' },
      { de: 'Wir suchen ab September einen Kita-Platz für unser Kind. Wie läuft die Anmeldung?', es: 'Buscamos desde septiembre una plaza en guardería para nuestro hijo. ¿Cómo funciona la inscripción?', grammarTag: 'W-Frage' },
      { de: 'Können wir nächste Woche für ein kurzes Gespräch vorbeikommen?', es: '¿Podemos pasar la próxima semana para una conversación breve?', grammarTag: 'Modal' },
    ],
    targetVocabulary: [
      { termDe: 'umziehen / umgezogen', translationEs: 'mudarse de casa o ciudad', exampleDe: 'Wir sind gerade nach Deutschland umgezogen.' },
      { termDe: 'die Nachbarschaft', translationEs: 'el vecindario / comunidad', exampleDe: 'Die Nachbarschaft hier ist sehr freundlich.' },
      { termDe: 'vorbeikommen', translationEs: 'pasarse en persona', exampleDe: 'Darf ich morgen kurz vorbeikommen?' },
    ],
    prompt:
      'Eres una persona amable de la dirección de una guardería/colegio o vecina del barrio en Alemania (nivel puente A2–B1). Empieza diciendo exactamente: "Hallo und herzlich willkommen in unserem Viertel! Sind Sie neu hierhergezogen?". Ayuda al usuario a presentarse con su familia, resolver dudas sobre Kita/colegio o convivencia y acordar una visita breve. Responde SOLO en alemán natural A2–B1.',
  },
]);

export const REAL_TO_CALL_SCENARIO_MAP = Object.freeze({
  mission_bakery_order: 'restaurant',
  mission_pharmacy_symptoms: 'reloc_arzttermin_krankenkasse',
  mission_doctor_call: 'reloc_arzttermin_krankenkasse',
  mission_buergeramt_desk: 'reloc_buergeramt_anmeldung',
  mission_hardware_store: 'lager_werkstatt',
  mission_enpal_indoor_briefing: 'reloc_erster_arbeitstag_indoor',
  mission_enpal_indoor_handover: 'reloc_erster_arbeitstag_indoor',
  mission_stvo_workshop: 'police_roadside',
  mission_post_bank_counter: 'reloc_bank_behoerden',
  mission_it_support_call: 'it_helpdesk',
  mission_neighbor_smalltalk: 'reloc_schule_kita_nachbarschaft',
});

export function resolveCallScenarioIdForRealMission(missionId) {
  if (!missionId || typeof missionId !== 'string') return null;
  return REAL_TO_CALL_SCENARIO_MAP[missionId.trim()] || null;
}
