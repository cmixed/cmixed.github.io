/// <reference types="vite/client" />

declare module 'virtual:projects' {
  const projects: import('./scripts/project-card').ProjectEntry[];
  export default projects;
}

interface Window {
  toggleTheme(): string;
}
