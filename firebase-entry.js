import * as app from 'firebase/app';
import * as auth from 'firebase/auth';
import * as firestore from 'firebase/firestore';
import * as functions from 'firebase/functions';

// Export Firebase namespaces from one consistent SDK instance.
window.__GGM_FIREBASE_MODULES = { app, auth, firestore, functions };
