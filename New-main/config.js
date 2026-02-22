const firebaseConfig = {
    apiKey: "AIzaSyCT2Djb-8AsT6s4I7OIv7QbbfBWU6MTF78",
    authDomain: "ject123.firebaseapp.com",
    projectId: "ject123",
    storageBucket: "ject123.firebasestorage.app",
    messagingSenderId: "286735765863",
    appId: "1:286735765863:web:defe47b859d36e6528dfc2",
    measurementId: "G-XKGDNNYRXV"
  };

  
  // Initialize Firebase
  firebase.initializeApp(firebaseConfig);
  
  // Initialize Firebase services
  const auth = firebase.auth();
  const db = firebase.firestore();
  db.settings({ timestampsInSnapshots: true });
  
  // Enable Firestore offline persistence
  db.enablePersistence()
    .catch((err) => {
      console.log("Firestore offline persistence not enabled:", err);
    });


// Set auth persistence
auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
  .catch((error) => {
    console.error("Error setting auth persistence:", error);
  });