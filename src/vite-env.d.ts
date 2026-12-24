/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The LaunchDarkly environment's client-side ID. Leave it unset to run without flags. */
  readonly VITE_LD_CLIENT_SIDE_ID?: string;
}
