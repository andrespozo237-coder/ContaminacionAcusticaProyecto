/**
 * Ícono vectorial de audífonos de diadema (over-ear / on-ear) con arco superior y copas acolchadas.
 */
export function IconoAudifonoDiadema({ size = 38 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        d="M8.5 22v-3.5a11.5 11.5 0 0 1 23 0V22"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M14 8.1a11.5 11.5 0 0 1 12 0"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <rect
        x="5"
        y="19.5"
        width="6.5"
        height="12.5"
        rx="3.25"
        fill="currentColor"
        fillOpacity="0.12"
        strokeWidth="1.8"
      />
      <rect
        x="28.5"
        y="19.5"
        width="6.5"
        height="12.5"
        rx="3.25"
        fill="currentColor"
        fillOpacity="0.12"
        strokeWidth="1.8"
      />
      <path
        d="M11.5 22.5v6.5M28.5 22.5v6.5"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  )
}

/**
 * Ícono vectorial de un par de audífonos de botón (in-ear / earbuds) sin diadema.
 */
export function IconoAudifonoBoton({ size = 38 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {/* Audífono izquierdo */}
      <path
        d="M10.5 12.2c-2 0-3.5 1.1-3.5 2.6s1.5 2.6 3.5 2.6"
        fill="currentColor"
        fillOpacity="0.2"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M14 10.2c2.3 0 4.1 1.9 4.1 4.4 0 1.8-.9 3.3-1.6 4.4v10.4a1.5 1.5 0 0 1-3 0V19.1c-1.7-.4-3-2-3-4.3 0-2.6 1.5-4.6 3.5-4.6Z"
        fill="currentColor"
        fillOpacity="0.1"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="14.3" cy="14.6" r="1.15" fill="currentColor" stroke="none" opacity="0.65" />

      {/* Audífono derecho */}
      <path
        d="M29.5 12.2c2 0 3.5 1.1 3.5 2.6s-1.5 2.6-3.5 2.6"
        fill="currentColor"
        fillOpacity="0.2"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M26 10.2c-2.3 0-4.1 1.9-4.1 4.4 0 1.8.9 3.3 1.6 4.4v10.4a1.5 1.5 0 0 0 3 0V19.1c1.7-.4 3-2 3-4.3 0-2.6-1.5-4.6-3.5-4.6Z"
        fill="currentColor"
        fillOpacity="0.1"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="25.7" cy="14.6" r="1.15" fill="currentColor" stroke="none" opacity="0.65" />
    </svg>
  )
}

/**
 * Ícono de altavoz con ondas sonoras para el botón de reproducción de prueba.
 */
export function IconoAltavoz({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fillOpacity="0.2" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  )
}
