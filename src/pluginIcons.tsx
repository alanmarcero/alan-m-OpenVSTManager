import type { ReactNode } from 'react';

interface IconShape {
  variant: number;
  render: () => ReactNode;
}

const PLUGIN_ICONS: Record<string, IconShape> = {
  openedmdelay: {
    variant: 0,
    render: () => (
      <>
        <path d="M11 33c4-14 14-14 18-3" opacity=".45" />
        <path d="M23 31c3-9 10-9 13-1" opacity=".65" />
        <rect x="9" y="21" width="5" height="17" rx="2.5" fill="currentColor" fillOpacity=".22" />
        <rect x="19" y="25" width="4.5" height="13" rx="2.25" fill="currentColor" fillOpacity=".18" />
        <rect x="28.5" y="28.5" width="4" height="9.5" rx="2" fill="currentColor" fillOpacity=".14" />
        <rect x="37" y="31.5" width="4" height="6.5" rx="2" />
        <circle cx="11.5" cy="14.5" r="2.2" fill="currentColor" stroke="none" />
      </>
    ),
  },
  openwalllimiter: {
    variant: 1,
    render: () => (
      <>
        <path d="M9 17V12h6v5h5v-5h6v5h5v-5h6v5h6v4H9z" fill="currentColor" fillOpacity=".2" />
        <path d="M9 21h34" />
        <path d="M10 38c3-9 6-14 9-14h14c3 0 6 5 9 14" />
        <path d="M19 29h14" opacity=".6" />
        <path d="M14 39h24" opacity=".4" />
      </>
    ),
  },
  openglitchfx: {
    variant: 2,
    render: () => (
      <>
        <path d="M8 26h5V14h6v24h7V18h5v11h6V14h4v12h3" />
        <path d="M12 10h8M31 41h9" opacity=".55" />
        <rect x="19" y="20" width="6" height="6" rx="1" fill="currentColor" fillOpacity=".22" stroke="none" />
      </>
    ),
  },
  openedmfilter: {
    variant: 3,
    render: () => (
      <>
        <path d="M7 36h38" opacity=".4" />
        <path d="M8 35c7 0 9-20 15-20s5 20 19 20" fill="currentColor" fillOpacity=".14" />
        <path d="M8 35c7 0 9-20 15-20s5 20 19 20" />
        <circle cx="23" cy="15" r="2.5" fill="currentColor" stroke="none" />
        <path d="M23 19v17" strokeDasharray="2.5 2.5" opacity=".55" />
      </>
    ),
  },
  openkicker: {
    variant: 4,
    render: () => (
      <>
        <circle cx="31" cy="30" r="10.5" fill="currentColor" fillOpacity=".14" />
        <circle cx="31" cy="30" r="4" />
        <path d="M10 13c2 15 8 18 14 17" />
        <circle cx="10" cy="13" r="2.2" fill="currentColor" stroke="none" />
      </>
    ),
  },
  openfruit: {
    variant: 5,
    render: () => (
      <>
        <rect x="10" y="12" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity=".28" />
        <rect x="22" y="12" width="7.5" height="7.5" rx="2" />
        <rect x="34" y="12" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity=".28" />
        <rect x="10" y="22.5" width="7.5" height="7.5" rx="2" />
        <rect x="22" y="22.5" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity=".28" />
        <rect x="34" y="22.5" width="7.5" height="7.5" rx="2" />
        <rect x="10" y="33" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity=".28" />
        <rect x="22" y="33" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity=".28" />
        <rect x="34" y="33" width="7.5" height="7.5" rx="2" fill="currentColor" fillOpacity=".28" />
      </>
    ),
  },
  openclapper: {
    variant: 6,
    render: () => (
      <>
        <path d="M10 26v6M15 20v14M20 15v22" />
        <path d="M25 22c5-7 13-7 18-2v12c-5 5-13 5-18-2z" fill="currentColor" fillOpacity=".18" />
        <path d="M29 19l9-5M29 33l9 5" opacity=".55" />
      </>
    ),
  },
  opensmacker: {
    variant: 7,
    render: () => (
      <>
        <ellipse cx="26" cy="21" rx="14" ry="5.5" fill="currentColor" fillOpacity=".18" />
        <path d="M12 21v12c0 3 6.3 5.5 14 5.5s14-2.5 14-5.5V21" />
        <path d="M18 33l16-4M18 29l16 4" opacity=".6" />
        <path d="M26 11v4M19 12l2 3M33 12l-2 3" />
      </>
    ),
  },
  openhatter: {
    variant: 8,
    render: () => (
      <>
        <path d="M9 24c11-4 23-4 34 0-11 2-23 2-34 0z" fill="currentColor" fillOpacity=".22" />
        <path d="M10 30c10 3 22 3 32 0" />
        <path d="M26 14v33M21 43h10" />
        <path d="M16 17c3-4 17-4 20 0" opacity=".6" />
      </>
    ),
  },
  opensausage: {
    variant: 9,
    render: () => (
      <>
        <path d="M8 33c7 0 9-16 18-16s11 16 18 16" fill="currentColor" fillOpacity=".16" />
        <path d="M8 33c7 0 9-16 18-16s11 16 18 16" />
        <rect x="16" y="13" width="20" height="7" rx="3.5" opacity=".5" />
        <path d="M10 38h32" opacity=".4" />
      </>
    ),
  },
  openducker: {
    variant: 10,
    render: () => (
      <>
        <path d="M8 17h36" strokeDasharray="3 3" opacity=".45" />
        <path d="M9 17v19c5 0 9-15 17-19v19c5 0 9-15 17-19v7" />
        <circle cx="9" cy="36" r="2" fill="currentColor" stroke="none" />
        <circle cx="26" cy="36" r="2" fill="currentColor" stroke="none" />
      </>
    ),
  },
  opentunereq: {
    variant: 11,
    render: () => (
      <>
        <path d="M7 28c5 0 6-12 12-12s7 18 13 18 7-13 13-13" />
        <circle cx="19" cy="16" r="2.6" fill="currentColor" />
        <circle cx="32" cy="34" r="2.6" fill="currentColor" />
        <path d="M10 40h32" opacity=".4" />
        <path d="M19 36v4M26 36v4M32 37v3" opacity=".55" />
      </>
    ),
  },
  openbassspace: {
    variant: 12,
    render: () => (
      <>
        <path d="M14 14c-6 5-6 19 0 24M38 14c6 5 6 19 0 24" opacity=".6" />
        <path d="M19 18c-4 4-4 12 0 16M33 18c4 4 4 12 0 16" />
        <circle cx="26" cy="26" r="4" fill="currentColor" fillOpacity=".32" />
        <path d="M26 34v6" />
      </>
    ),
  },
  'winamp-classic-equalizer-vst': {
    variant: 13,
    render: () => (
      <>
        <path d="M11 12v28M18.5 12v28M26 12v28M33.5 12v28M41 12v28" opacity=".45" />
        <rect x="8.5" y="17" width="5" height="5" rx="1.2" fill="currentColor" fillOpacity=".28" />
        <rect x="16" y="27" width="5" height="5" rx="1.2" fill="currentColor" fillOpacity=".28" />
        <rect x="23.5" y="14" width="5" height="5" rx="1.2" fill="currentColor" fillOpacity=".28" />
        <rect x="31" y="23" width="5" height="5" rx="1.2" fill="currentColor" fillOpacity=".28" />
        <rect x="38.5" y="29" width="5" height="5" rx="1.2" fill="currentColor" fillOpacity=".28" />
      </>
    ),
  },
  'winamp-classic-visualizer-vst': {
    variant: 14,
    render: () => (
      <>
        <path d="M9 17l6-4 5 7 6-9 5 8 6-6 6 4" />
        <rect x="10" y="30" width="4.5" height="10" rx="1" fill="currentColor" fillOpacity=".25" />
        <rect x="17" y="25" width="4.5" height="15" rx="1" fill="currentColor" fillOpacity=".25" />
        <rect x="24" y="21" width="4.5" height="19" rx="1" fill="currentColor" fillOpacity=".25" />
        <rect x="31" y="26" width="4.5" height="14" rx="1" fill="currentColor" fillOpacity=".25" />
        <rect x="38" y="32" width="4.5" height="8" rx="1" fill="currentColor" fillOpacity=".25" />
      </>
    ),
  },
  'openam-01': {
    variant: 4,
    render: () => (
      <>
        <rect x="8" y="11" width="36" height="30" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <path d="M15 17v11M22 17v11M29 17v11M36 17v11" opacity=".45" />
        <rect x="13" y="21" width="4" height="3" rx="0.8" fill="currentColor" stroke="none" />
        <rect x="20" y="18" width="4" height="3" rx="0.8" fill="currentColor" stroke="none" />
        <rect x="27" y="24" width="4" height="3" rx="0.8" fill="currentColor" stroke="none" />
        <rect x="34" y="20" width="4" height="3" rx="0.8" fill="currentColor" stroke="none" />
        <rect x="13" y="32" width="14" height="5" rx="1" fill="currentColor" fillOpacity=".25" />
        <circle cx="34" cy="34.5" r="2" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-08': {
    variant: 6,
    render: () => (
      <>
        <rect x="8" y="10" width="36" height="32" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <path d="M12 16h12M28 16h12" strokeWidth="2" />
        <circle cx="15" cy="23" r="2.5" />
        <circle cx="24" cy="23" r="2.5" />
        <circle cx="33" cy="23" r="2.5" />
        <path d="M13 30v7M20 30v7M27 30v7M34 30v7" opacity=".5" />
        <rect x="18" y="32" width="4" height="2.5" rx="0.7" fill="currentColor" stroke="none" />
        <rect x="32" y="31" width="4" height="2.5" rx="0.7" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-sp': {
    variant: 9,
    render: () => (
      <>
        <rect x="8" y="10" width="36" height="32" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <rect x="26" y="14" width="14" height="6" rx="1" fill="currentColor" fillOpacity=".24" />
        <circle cx="15" cy="19" r="3" />
        <circle cx="15" cy="31" r="3" />
        <circle cx="24" cy="31" r="3" />
        <circle cx="34" cy="31" r="3" />
        <path d="M27 24h12" opacity=".55" />
      </>
    ),
  },
  'openam-r2': {
    variant: 6,
    render: () => (
      <>
        <rect x="7" y="11" width="38" height="30" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <rect x="29" y="15" width="12" height="5" rx="1" fill="currentColor" fillOpacity=".26" />
        <circle cx="14" cy="18" r="2.4" />
        <circle cx="21" cy="18" r="2.4" />
        <circle cx="14" cy="27" r="2.4" />
        <circle cx="21" cy="27" r="2.4" />
        <circle cx="30" cy="27" r="2.4" />
        <circle cx="38" cy="27" r="2.4" />
        <path d="M12 35h28" opacity=".55" />
      </>
    ),
  },
  'openam-nl3': {
    variant: 1,
    render: () => (
      <>
        <rect x="7" y="10" width="38" height="32" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <path d="M12 24a6 6 0 1 1 11 3" opacity=".55" />
        <circle cx="17.5" cy="23" r="2.6" />
        <path d="M29 24a6 6 0 1 1 11 3" opacity=".55" />
        <circle cx="34.5" cy="23" r="2.6" />
        <rect x="13" y="33" width="26" height="4.5" rx="1.5" fill="currentColor" fillOpacity=".24" />
        <circle cx="22" cy="35.25" r="1.4" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-nl3-hw': {
    variant: 0,
    render: () => (
      <>
        <rect x="16" y="16" width="20" height="20" rx="2.5" fill="currentColor" fillOpacity=".16" />
        <path d="M21 10v6M26 10v6M31 10v6M21 36v6M26 36v6M31 36v6" opacity=".6" />
        <path d="M10 21h6M10 26h6M10 31h6M36 21h6M36 26h6M36 31h6" opacity=".6" />
        <circle cx="26" cy="26" r="5" />
        <circle cx="26" cy="26" r="1.8" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-nl1': {
    variant: 2,
    render: () => (
      <>
        <rect x="8" y="11" width="36" height="30" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <rect x="12" y="15" width="9" height="6" rx="1" fill="currentColor" fillOpacity=".28" />
        <path d="M16.5 26v10M13 31h7" />
        <circle cx="28" cy="18" r="2.3" />
        <circle cx="37" cy="18" r="2.3" />
        <rect x="25" y="25" width="5" height="11" rx="1" fill="currentColor" fillOpacity=".18" />
        <rect x="33" y="25" width="5" height="11" rx="1" fill="currentColor" fillOpacity=".18" />
      </>
    ),
  },
  'openam-prophetvs': {
    variant: 3,
    render: () => (
      <>
        <path d="M26 9 42 26 26 43 10 26Z" fill="currentColor" fillOpacity=".14" />
        <path d="M10 26h32M26 9v34" opacity=".45" />
        <circle cx="30" cy="22" r="3.2" fill="currentColor" fillOpacity=".32" />
        <circle cx="26" cy="9" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="42" cy="26" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="26" cy="43" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="10" cy="26" r="1.8" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-pss480': {
    variant: 5,
    render: () => (
      <>
        <rect x="7" y="12" width="38" height="28" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <rect x="11" y="16" width="11" height="5.5" rx="1" fill="currentColor" fillOpacity=".28" />
        <path d="M27 18.75h13" opacity=".55" />
        <path d="M11 26v10M16 26v10M21 26v10M26 26v10M31 26v10M36 26v10M41 26v10" />
        <rect x="14.5" y="26" width="3" height="5.5" rx=".5" fill="currentColor" stroke="none" />
        <rect x="24.5" y="26" width="3" height="5.5" rx=".5" fill="currentColor" stroke="none" />
        <rect x="34.5" y="26" width="3" height="5.5" rx=".5" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-pss680': {
    variant: 7,
    render: () => (
      <>
        <rect x="6" y="12" width="40" height="28" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <rect x="10" y="16" width="5" height="8" rx="1.5" fill="currentColor" fillOpacity=".24" />
        <rect x="19" y="16" width="8" height="4" rx=".8" fill="currentColor" fillOpacity=".28" />
        <rect x="30" y="16" width="4" height="4" rx=".8" />
        <rect x="37" y="16" width="4" height="4" rx=".8" />
        <path d="M10 28h32M15 28v8M20 28v8M25 28v8M30 28v8M35 28v8" />
        <rect x="18.5" y="28" width="3" height="4.5" rx=".5" fill="currentColor" stroke="none" />
        <rect x="28.5" y="28" width="3" height="4.5" rx=".5" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-pulse': {
    variant: 8,
    render: () => (
      <>
        <rect x="7" y="14" width="38" height="24" rx="2.5" fill="currentColor" fillOpacity=".12" />
        <rect x="11" y="18" width="11" height="7" rx="1" fill="currentColor" fillOpacity=".3" />
        <circle cx="28" cy="21.5" r="2.8" />
        <circle cx="37" cy="21.5" r="2.8" />
        <path d="M11 32h9l4-4 4 4h11" />
      </>
    ),
  },
  'openam-sx240': {
    variant: 10,
    render: () => (
      <>
        <rect x="7" y="11" width="38" height="30" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <path d="M11 17h14M11 22h14" opacity=".6" />
        <rect x="29" y="15" width="12" height="9" rx="1" fill="currentColor" fillOpacity=".22" />
        <path d="M12 29v7M18 29v7M24 29v7M30 29v7M36 29v7M41 29v7" opacity=".55" />
        <circle cx="18" cy="31.5" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="30" cy="34" r="1.6" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-tx802': {
    variant: 11,
    render: () => (
      <>
        <rect x="9" y="11" width="8" height="7" rx="1.4" fill="currentColor" fillOpacity=".24" />
        <rect x="22" y="11" width="8" height="7" rx="1.4" fill="currentColor" fillOpacity=".24" />
        <rect x="35" y="11" width="8" height="7" rx="1.4" fill="currentColor" fillOpacity=".24" />
        <path d="M13 18v12M26 18v12M39 18v12M26 24h13" />
        <rect x="9" y="30" width="8" height="8" rx="1.4" />
        <rect x="22" y="30" width="8" height="8" rx="1.4" />
        <rect x="35" y="30" width="8" height="8" rx="1.4" />
        <path d="M13 42h26" opacity=".55" />
      </>
    ),
  },
  'openam-an1x': {
    variant: 13,
    render: () => (
      <>
        <rect x="7" y="10" width="38" height="32" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <circle cx="14" cy="17" r="2.2" />
        <circle cx="22" cy="17" r="2.2" />
        <circle cx="30" cy="17" r="2.2" />
        <circle cx="38" cy="17" r="2.2" />
        <circle cx="14" cy="25" r="2.2" />
        <circle cx="22" cy="25" r="2.2" />
        <circle cx="30" cy="25" r="2.2" />
        <circle cx="38" cy="25" r="2.2" />
        <rect x="11" y="33" width="30" height="4.5" rx="2" fill="currentColor" fillOpacity=".26" />
        <path d="M21 33v4.5" />
      </>
    ),
  },
  'openam-jx8p': {
    variant: 14,
    render: () => (
      <>
        <rect x="7" y="10" width="38" height="13" rx="2" fill="currentColor" fillOpacity=".12" />
        <rect x="11" y="13.5" width="15" height="5.5" rx="1" fill="currentColor" fillOpacity=".28" />
        <path d="M30 16.25h11" opacity=".6" />
        <rect x="7" y="27" width="38" height="15" rx="2" fill="currentColor" fillOpacity=".1" />
        <path d="M13 30v9M20 30v9M27 30v9M34 30v9M40 30v9" opacity=".5" />
        <rect x="11.5" y="32" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="18.5" y="35" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="25.5" y="31" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="32.5" y="34" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
      </>
    ),
  },
  'openam-qs61': {
    variant: 4,
    render: () => (
      <>
        <rect x="7" y="11" width="38" height="30" rx="2.5" fill="currentColor" fillOpacity=".1" />
        <rect x="24" y="15" width="17" height="8" rx="1.2" fill="currentColor" fillOpacity=".28" />
        <rect x="11" y="27" width="3.5" height="9" rx=".8" fill="currentColor" fillOpacity=".3" />
        <rect x="16.5" y="22" width="3.5" height="14" rx=".8" fill="currentColor" fillOpacity=".3" />
        <rect x="22" y="29" width="3.5" height="7" rx=".8" fill="currentColor" fillOpacity=".3" />
        <rect x="27.5" y="26" width="3.5" height="10" rx=".8" fill="currentColor" fillOpacity=".3" />
        <path d="M35 28h6M35 33h6" opacity=".65" />
      </>
    ),
  },
  'openam-dm12': {
    variant: 11,
    render: () => (
      <>
        <rect x="7" y="9" width="38" height="17" rx="2" fill="currentColor" fillOpacity=".12" />
        <path d="M12 12v11M17 12v11M35 12v11M40 12v11" opacity=".55" />
        <rect x="10.5" y="15" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="15.5" y="18" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="21" y="12" width="10" height="8" rx="1.2" fill="currentColor" fillOpacity=".3" />
        <rect x="33.5" y="14" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="38.5" y="17" width="3" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="7" y="29" width="38" height="14" rx="1.8" fill="currentColor" fillOpacity=".1" />
        <path d="M13 29v14M19 29v14M25 29v14M31 29v14M37 29v14" opacity=".45" />
        <path d="M11.5 29v8M17.5 29v8M29.5 29v8M35.5 29v8" strokeWidth="2.4" />
      </>
    ),
  },
  'openam-virusclassic': {
    variant: 9,
    render: () => (
      <>
        <rect x="6" y="8" width="3.5" height="36" rx="1" fill="currentColor" fillOpacity=".35" />
        <rect x="42.5" y="8" width="3.5" height="36" rx="1" fill="currentColor" fillOpacity=".35" />
        <rect x="9.5" y="9" width="33" height="17" rx="1.2" fill="currentColor" fillOpacity=".14" />
        <path d="M12 13h5l2 2h7v8H12z" fill="currentColor" fillOpacity=".24" />
        <rect x="28" y="13" width="12" height="5.5" rx="1" fill="currentColor" fillOpacity=".36" />
        <circle cx="15" cy="19" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="20.5" cy="19" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="31" cy="22" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="36.5" cy="22" r="1.5" fill="currentColor" stroke="none" />
        <path d="M9.5 28h33" strokeWidth="2.2" />
        <rect x="9.5" y="30" width="8" height="12.5" rx="1" fill="currentColor" fillOpacity=".22" />
        <path d="M12.2 33v6.5M14.8 33v6.5" strokeWidth="1.5" />
        <rect x="18.5" y="30" width="24" height="12.5" rx="1" fill="currentColor" fillOpacity=".09" />
        <path d="M23.3 30v12.5M28.1 30v12.5M32.9 30v12.5M37.7 30v12.5" opacity=".45" />
        <path d="M22.1 30v7.2M26.9 30v7.2M36.5 30v7.2" strokeWidth="2.1" />
      </>
    ),
  },
  'openam-virusa': {
    variant: 9,
    render: () => (
      <>
        <rect x="6" y="8" width="3.5" height="36" rx="1" fill="currentColor" fillOpacity=".35" />
        <rect x="42.5" y="8" width="3.5" height="36" rx="1" fill="currentColor" fillOpacity=".35" />
        <rect x="9.5" y="9" width="33" height="17" rx="1.2" fill="currentColor" fillOpacity=".14" />
        <rect x="12" y="12.5" width="7" height="10.5" rx="1" fill="currentColor" fillOpacity=".26" />
        <rect x="20.5" y="12.5" width="6.5" height="5.5" rx="1" fill="currentColor" fillOpacity=".24" />
        <rect x="20.5" y="19" width="6.5" height="4" rx="0.8" fill="currentColor" fillOpacity=".38" />
        <rect x="28.5" y="12.5" width="11.5" height="10.5" rx="1" fill="currentColor" fillOpacity=".26" />
        <circle cx="15.5" cy="16" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="31.5" cy="16" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="36.8" cy="16" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="34.2" cy="20.4" r="1.4" fill="currentColor" stroke="none" />
        <path d="M9.5 28h33" strokeWidth="2.2" />
        <rect x="9.5" y="30" width="8" height="12.5" rx="1" fill="currentColor" fillOpacity=".22" />
        <path d="M12.2 33v6.5M14.8 33v6.5" strokeWidth="1.5" />
        <rect x="18.5" y="30" width="24" height="12.5" rx="1" fill="currentColor" fillOpacity=".09" />
        <path d="M23.3 30v12.5M28.1 30v12.5M32.9 30v12.5M37.7 30v12.5" opacity=".45" />
        <path d="M22.1 30v7.2M26.9 30v7.2M36.5 30v7.2" strokeWidth="2.1" />
      </>
    ),
  },
  'openam-tx81z': {
    variant: 12,
    render: () => (
      <>
        <rect x="7" y="9" width="38" height="10.5" rx="1.8" fill="currentColor" fillOpacity=".14" />
        <rect x="10.5" y="12.2" width="3.4" height="4.2" rx=".7" fill="currentColor" fillOpacity=".32" />
        <rect x="16" y="11.8" width="11.5" height="5" rx=".9" fill="currentColor" fillOpacity=".3" />
        <path d="M30.5 14.3h11" strokeWidth="2.1" opacity=".7" />
        <rect x="7" y="23" width="38" height="20" rx="2" fill="currentColor" fillOpacity=".1" />
        <circle cx="13" cy="28.5" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="19" cy="28.5" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="25" cy="28.5" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="31" cy="28.5" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="13" cy="36.5" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="19" cy="36.5" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="25" cy="36.5" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="31" cy="36.5" r="1.5" fill="currentColor" stroke="none" />
        <rect x="36.2" y="26.5" width="5.2" height="2.4" rx=".6" fill="currentColor" stroke="none" />
        <rect x="36.2" y="31.2" width="5.2" height="2.4" rx=".6" fill="currentColor" stroke="none" opacity=".6" />
        <rect x="36.2" y="35.9" width="5.2" height="2.4" rx=".6" fill="currentColor" stroke="none" opacity=".6" />
      </>
    ),
  },
  'openam-atc1': {
    variant: 8,
    render: () => (
      <>
        <rect x="7" y="10" width="38" height="16" rx="2" fill="currentColor" fillOpacity=".14" />
        <rect x="21" y="14" width="10" height="6" rx="1" fill="currentColor" fillOpacity=".32" />
        <circle cx="37" cy="18" r="3" />
        <rect x="11" y="14" width="3" height="3" rx=".6" fill="currentColor" stroke="none" />
        <rect x="16" y="14" width="3" height="3" rx=".6" fill="currentColor" stroke="none" opacity=".65" />
        <rect x="7" y="29" width="38" height="13" rx="2" fill="currentColor" fillOpacity=".1" />
        <rect x="10.5" y="32.5" width="6.5" height="6" rx="1" fill="currentColor" fillOpacity=".32" />
        <rect x="19" y="32.5" width="6.5" height="6" rx="1" opacity=".7" />
        <rect x="27.5" y="32.5" width="6.5" height="6" rx="1" opacity=".7" />
        <rect x="36" y="32.5" width="5.5" height="6" rx="1" opacity=".7" />
      </>
    ),
  },
  'openam-alphajuno2': {
    variant: 2,
    render: () => (
      <>
        <rect x="7" y="10" width="38" height="15" rx="2" fill="currentColor" fillOpacity=".12" />
        <rect x="11" y="13.5" width="13" height="5.5" rx="1" fill="currentColor" fillOpacity=".3" />
        <circle cx="36" cy="17.5" r="4.2" fill="currentColor" fillOpacity=".22" />
        <circle cx="36" cy="17.5" r="1.4" fill="currentColor" stroke="none" />
        <rect x="7" y="28" width="38" height="14" rx="1.8" fill="currentColor" fillOpacity=".1" />
        <path d="M13 28v14M19 28v14M25 28v14M31 28v14M37 28v14" opacity=".45" />
        <path d="M11.5 28v7.5M17.5 28v7.5M29.5 28v7.5M35.5 28v7.5" strokeWidth="2.2" />
      </>
    ),
  },
  'openam-sq80': {
    variant: 3,
    render: () => (
      <>
        <rect x="7" y="10" width="38" height="16" rx="2" fill="currentColor" fillOpacity=".13" />
        <rect x="14" y="13.5" width="24" height="5.5" rx="1" fill="currentColor" fillOpacity=".32" />
        <path d="M11 22.5h5M20 22.5h5M29 22.5h5M38 22.5h3" strokeWidth="2" opacity=".75" />
        <rect x="7" y="29" width="38" height="13" rx="1.8" fill="currentColor" fillOpacity=".1" />
        <path d="M11 38c3-6 6-6 9 0s6 6 9 0 6-6 12-2" />
      </>
    ),
  },
  openvanguard: {
    variant: 0,
    render: () => (
      <>
        <rect x="7" y="9" width="38" height="34" rx="2.5" fill="currentColor" fillOpacity=".11" />
        <path d="M11 22l7-8v8l7-8v8l7-8v8l9-7" />
        <rect x="11" y="28" width="4" height="4" rx=".8" fill="currentColor" stroke="none" />
        <rect x="17" y="28" width="4" height="4" rx=".8" fill="currentColor" stroke="none" opacity=".35" />
        <rect x="23" y="28" width="4" height="4" rx=".8" fill="currentColor" stroke="none" />
        <rect x="29" y="28" width="4" height="4" rx=".8" fill="currentColor" stroke="none" />
        <rect x="35" y="28" width="5" height="4" rx=".8" fill="currentColor" stroke="none" opacity=".35" />
        <rect x="11" y="34.5" width="4" height="4" rx=".8" fill="currentColor" stroke="none" opacity=".35" />
        <rect x="17" y="34.5" width="4" height="4" rx=".8" fill="currentColor" stroke="none" />
        <rect x="23" y="34.5" width="4" height="4" rx=".8" fill="currentColor" stroke="none" />
        <rect x="29" y="34.5" width="4" height="4" rx=".8" fill="currentColor" stroke="none" opacity=".35" />
        <rect x="35" y="34.5" width="5" height="4" rx=".8" fill="currentColor" stroke="none" />
      </>
    ),
  },
  openzeta: {
    variant: 5,
    render: () => (
      <>
        <rect x="7" y="9" width="22" height="19" rx="2" fill="currentColor" fillOpacity=".14" />
        <path d="M10 24c2.5-10 4.5-10 6.5-2s3.5-8 6 2c1.5-5 2.5-5 4 0" />
        <rect x="32" y="9" width="13" height="19" rx="2" fill="currentColor" fillOpacity=".12" />
        <path d="M38.5 11v15M34 18.5h9" opacity=".45" />
        <circle cx="40.5" cy="15.5" r="2.1" fill="currentColor" stroke="none" />
        <path d="M9 39c4 0 6-9 9.5-9s3.5 7 7 7 3.5-8 7.5-8 5 10 10 10" />
      </>
    ),
  },
  'openam-k3': {
    variant: 7,
    render: () => (
      <>
        <rect x="7" y="9" width="38" height="14" rx="2" fill="currentColor" fillOpacity=".13" />
        <rect x="11" y="12.5" width="9" height="6.5" rx="1" fill="currentColor" fillOpacity=".34" />
        <circle cx="37" cy="16" r="3.6" fill="currentColor" fillOpacity=".22" />
        <circle cx="37" cy="16" r="1.2" fill="currentColor" stroke="none" />
        <rect x="11" y="27" width="2.6" height="13" rx=".7" fill="currentColor" stroke="none" />
        <rect x="16" y="30" width="2.6" height="10" rx=".7" fill="currentColor" stroke="none" opacity=".8" />
        <rect x="21" y="25.5" width="2.6" height="14.5" rx=".7" fill="currentColor" stroke="none" />
        <rect x="26" y="32" width="2.6" height="8" rx=".7" fill="currentColor" stroke="none" opacity=".7" />
        <rect x="31" y="28.5" width="2.6" height="11.5" rx=".7" fill="currentColor" stroke="none" opacity=".85" />
        <rect x="36" y="34" width="2.6" height="6" rx=".7" fill="currentColor" stroke="none" opacity=".6" />
        <path d="M9.5 41.5h33" opacity=".55" />
      </>
    ),
  },
  'openam-cz1': {
    variant: 10,
    render: () => (
      <>
        <rect x="7" y="9" width="38" height="12" rx="2" fill="currentColor" fillOpacity=".13" />
        <rect x="15" y="12" width="22" height="6" rx="1" fill="currentColor" fillOpacity=".32" />
        <rect x="7" y="24" width="17" height="18" rx="2" fill="currentColor" fillOpacity=".1" />
        <path d="M10 39L14.5 27.5 21 26.5" />
        <circle cx="14.5" cy="27.5" r="1.7" fill="currentColor" stroke="none" />
        <rect x="27" y="24" width="18" height="18" rx="2" fill="currentColor" fillOpacity=".1" />
        <path d="M29.5 39l3-10 3.5 4 3.5-5.5 3.5 11.5" />
      </>
    ),
  },
};

const ALIAS_KEYS: Record<string, string> = {
  openedmkick: 'openkicker',
  openmaster: 'openbassspace',
  openam01: 'openam-01',
  openam08: 'openam-08',
  openamsp: 'openam-sp',
  openamr2: 'openam-r2',
  openamnl3: 'openam-nl3',
  opennl3: 'openam-nl3-hw',
  openamnl1: 'openam-nl1',
  openamprophetvs: 'openam-prophetvs',
  openpss480: 'openam-pss480',
  openampss680: 'openam-pss680',
  openampulse: 'openam-pulse',
  openamsx240: 'openam-sx240',
  openam_tx802: 'openam-tx802',
  openamtx802: 'openam-tx802',
  openan1x: 'openam-an1x',
  openjx8p: 'openam-jx8p',
  'alesis-qs61-emulator': 'openam-qs61',
  'alesis-qs6.1': 'openam-qs61',
  openamdm12: 'openam-dm12',
  openamvirusclassic: 'openam-virusclassic',
  openamvirusa: 'openam-virusa',
  openamtx81z: 'openam-tx81z',
  openam_tx81z: 'openam-tx81z',
  openamatc1: 'openam-atc1',
  openalphajuno2: 'openam-alphajuno2',
  openamalphajuno2: 'openam-alphajuno2',
  openamsq80: 'openam-sq80',
  openam_sq80: 'openam-sq80',
  openamk3: 'openam-k3',
  openam_k3: 'openam-k3',
  openamcz1: 'openam-cz1',
  openam_cz1: 'openam-cz1',
};

export function BrandMark({ size = 25 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 3 27 8.5 28.5 20.5 22.5 29H9.5L3.5 20.5 5 8.5Z" strokeWidth="1.6" fill="currentColor" fillOpacity=".1" />
      <rect x="9.2" y="13.5" width="2.6" height="8" rx="1.3" fill="currentColor" stroke="none" opacity=".72" />
      <rect x="14.7" y="8.5" width="2.6" height="13" rx="1.3" fill="currentColor" stroke="none" />
      <rect x="20.2" y="13.5" width="2.6" height="8" rx="1.3" fill="currentColor" stroke="none" opacity=".72" />
      <path d="M11.5 23.8 16 26.3 20.5 23.8" strokeWidth="1.75" />
    </svg>
  );
}

export function PluginGlyph({ id, large = false }: { id: string; large?: boolean }) {
  const normalized = ALIAS_KEYS[id.toLowerCase()] ?? id.toLowerCase();
  const entry = PLUGIN_ICONS[normalized];
  const variant = entry ? entry.variant : [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 15;
  const content = entry ? entry.render() : (
    <>
      <circle cx="26" cy="26" r="14" opacity=".4" />
      <path d="M15 26c4-9 8-9 11 0s7 9 11 0" />
    </>
  );
  return (
    <span className={`plugin-glyph glyph-${variant}${large ? ' glyph-large' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        {content}
      </svg>
    </span>
  );
}
