interface AppLogoProps {
  className?: string
}

export function AppLogo({ className }: AppLogoProps) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#1b1b1b" />
      <g transform="translate(-2.4 2.7) rotate(-16 16.8 31)" stroke="#3D8BFF" strokeWidth="3" strokeLinejoin="round">
        <path d="M26 17H12a4 4 0 0 0-4 4v20a4 4 0 0 0 4 4h14" />
        <path d="M19.2 22.8v16.4L26 34.98v-7.96L19.2 22.8z" fill="#3D8BFF" stroke="none" />
      </g>
      <g transform="translate(2.6 -2.3) rotate(14 35.2 31)" stroke="#3D8BFF" strokeWidth="3" strokeLinejoin="round">
        <path d="M26 17h14a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H26" />
        <path d="M26 27.02v7.96L32.4 31 26 27.02z" fill="#3D8BFF" stroke="none" />
      </g>
      <path
        d="M26.8 23c6.4 2.8 11.6 6 15.6 9.8"
        stroke="#F4F4F4"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M27.2 43c6.2-3 11.4-6.2 15.2-9.8"
        stroke="#F4F4F4"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="42.8" cy="33" r="2.4" fill="#F4F4F4" />
      <path d="M44.8 31.2 49.2 27.2" stroke="#F4F4F4" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M45 34.8 49.6 39.2" stroke="#F4F4F4" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="52.4" cy="25.2" r="4.4" stroke="#F4F4F4" strokeWidth="2.8" />
      <circle cx="52.8" cy="41.2" r="4.4" stroke="#F4F4F4" strokeWidth="2.8" />
    </svg>
  )
}
