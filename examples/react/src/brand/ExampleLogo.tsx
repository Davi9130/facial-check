/** Example logo (fictional brand), passed to `<FaceLiveness logo={…} />`. */
export function ExampleLogo() {
  return (
    <svg width="132" height="32" viewBox="0 0 132 32" role="img" aria-label="Acme ID">
      <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="16" cy="16" r="5" fill="currentColor" />
      <text x="38" y="23" fill="currentColor" fontFamily="system-ui, sans-serif" fontSize="20" fontWeight="700">
        Acme ID
      </text>
    </svg>
  );
}
