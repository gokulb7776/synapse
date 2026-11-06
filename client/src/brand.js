/**
 * Brand Configuration — Single source of truth for all copy, branding, and text tokens.
 */
export const BRAND = {
  name: 'Synapse',
  wordmark: 'Synapse',
  suffix: '', // default: no suffix
  tagline: 'Turn your notes into a living knowledge graph',
  documentTitle: 'Synapse — Turn your notes into a knowledge graph',
  metaDescription: 'Write in markdown, link ideas with [[double brackets]], and explore how everything connects on an interactive graph.',
  description: 'Write in markdown, link ideas with [[double brackets]], and explore how everything connects on an interactive graph.',
  og: {
    title: 'Synapse — Turn your notes into a knowledge graph',
    description: 'Write in markdown, link ideas with [[double brackets]], and explore how everything connects on an interactive graph.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Synapse — Turn your notes into a knowledge graph',
    description: 'Write in markdown, link ideas with [[double brackets]], and explore how everything connects on an interactive graph.',
  },
  landing: {
    badge: 'Networked note-taking',
    headline: {
      line1Prefix: 'Turn your ',
      line1Italic: 'notes',
      line1Suffix: ' into',
      line2: 'a living knowledge graph.',
    },
    lede: 'Write in markdown, link ideas with [[double brackets]], and explore how everything connects on an interactive graph.',
    cta: {
      primarySignedOut: 'Create your graph',
      primarySignedIn: 'Open your graph',
      secondary: 'Explore the demo',
      headerLogin: 'Log in',
      headerGetStarted: 'Get started',
      headerSignedIn: 'Open app',
    },
    nav: [], // Old links removed per spec: no real destinations, no placeholder '#' links
    stats: [
      {
        id: 'sync',
        label: 'Links and tags sync on every save',
        icon: 'link',
      },
      {
        id: 'graph',
        label: 'Interactive graph powered by Neo4j',
        icon: 'graph',
      },
      {
        id: 'privacy',
        label: 'Private to your account',
        icon: 'lock',
      },
    ],
  },
  auth: {
    loginTitle: 'Log in',
    signupTitle: 'Create account',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    confirmPasswordLabel: 'Confirm password',
    loginButton: 'Log in',
    loggingInButton: 'Logging in...',
    signupButton: 'Create account',
    signingUpButton: 'Creating account...',
    googleButton: 'Continue with Google',
    switchToSignupPrompt: "Don't have an account?",
    switchToSignupLink: 'Create account',
    switchToLoginPrompt: 'Already have an account?',
    switchToLoginLink: 'Log in',
  },
  app: {
    loadingGraph: 'Rendering knowledge graph...',
    loadingNotes: 'Loading notes...',
    loadingNote: 'Loading note...',
    emptyNotesTitle: 'No notes yet',
    emptyNotesMessage: 'Create your first note to get started.',
    createNoteButton: 'Create note',
    emptySelectNoteTitle: 'Select or create a note',
    emptySelectNoteMessage: 'Choose a note from the sidebar or create a new one.',
    emptyGraphTitle: 'Empty Knowledge Graph',
    emptyGraphMessage: 'No notes or matching connections found. Create notes with [[wiki links]] and #tags to watch your graph grow.',
    goToNotesButton: 'Go to Notes',
    deleteNoteConfirm: 'Delete this note?',
  },
  notFound: {
    title: 'Page not found',
    description: 'The page you are looking for does not exist.',
    backHome: 'Back to home',
  },
};

export default BRAND;
