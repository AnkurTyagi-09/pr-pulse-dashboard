// Minimal root layout — this project is an API-only backend (no pages of
// its own). Required by Next.js App Router even when you never render UI.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
