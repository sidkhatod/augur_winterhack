import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Amplify } from "aws-amplify";
import { Authenticator } from "@aws-amplify/ui-react";
import "@aws-amplify/ui-react/styles.css";
import "./styles.css";
import "./theme.css";
import App from "./App";

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: import.meta.env.VITE_USER_POOL_ID,
      userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID,
      loginWith: { email: true },
    },
  },
});

const formFields = {
  signUp: {
    given_name: { label: "First name", placeholder: "What should Augur call you?", order: 1, isRequired: true },
    email: { order: 2 },
    password: { order: 3 },
    confirm_password: { order: 4 },
  },
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Authenticator.Provider>
      <BrowserRouter>
        <App formFields={formFields} />
      </BrowserRouter>
    </Authenticator.Provider>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
