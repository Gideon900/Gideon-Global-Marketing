import * as app from 'firebase/app';
import * as auth from 'firebase/auth';
import * as firestore from 'firebase/firestore';

// Export all three namespaces from one bundled Firebase SDK instance.
window.__GGM_FIREBASE_MODULES = { app, auth, firestore };
