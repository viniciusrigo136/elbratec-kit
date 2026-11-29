import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Sem globals no Vitest, a limpeza automática do Testing Library precisa ser registrada aqui.
afterEach(() => cleanup());
