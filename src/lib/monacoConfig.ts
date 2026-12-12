import { loader } from '@monaco-editor/react';

// Serve pre-built Monaco Editor assets & workers from same-origin /monaco/vs
// (mounted in server.ts from node_modules/monaco-editor/min/vs) to avoid
// cross-origin Worker importScripts errors and heavy Rollup bundling.
loader.config({
  paths: {
    vs: '/monaco/vs',
  },
});
