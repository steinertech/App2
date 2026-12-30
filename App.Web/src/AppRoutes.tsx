import { Routes, Route } from 'react-router-dom';
import Layout from './Layout.tsx';
import { AppStateProvider } from './AppState.tsx';
import App from './page/App.tsx';
import About from './page/About.tsx';
import Debug from './page/Debug.tsx';
import DebugLayout from './page/DebugLayout.tsx';
import DebugDynamic from './page/DebugDynamic.tsx';
import DebugComponent from './page/DebugComponent.tsx';
import SignUp from './page/SignUp.tsx';
import SignIn from './page/SignIn.tsx';
import SignOut from './page/SignOut.tsx';
import Project from './page/Project.tsx';
import Storage from './page/Storage.tsx';
import Schema from './page/Schema.tsx';
import SchemaLayout from './page/SchemaLayout.tsx';
import Dynamic from './page/Dynamic.tsx';
import Design from './page/Design.tsx';
import Design2 from './page/Design2.tsx';
import ContentPage from './page/Content.tsx';
import Content2 from './page/Content2.tsx';

export const routePaths = ['', 'about', 'debug', 'debug-dynamic', 'debug-component', 'sign-up', 'sign-in', 'sign-out', 'project', 'storage', 'schema', 'dynamic', 'design', 'design2', 'content', 'content2'];

function pageRoutes() {
  return (
    <>
      <Route index element={<App />} />
      <Route path="about" element={<About />} />
      <Route element={<DebugLayout />}>
        <Route path="debug" element={<Debug />} />
        <Route path="debug-dynamic" element={<DebugDynamic />} />
        <Route path="debug-component" element={<DebugComponent />} />
      </Route>
      <Route path="sign-up" element={<SignUp />} />
      <Route path="sign-in" element={<SignIn />} />
      <Route path="sign-out" element={<SignOut />} />
      <Route path="project" element={<Project />} />
      <Route path="storage" element={<Storage />} />
      <Route element={<SchemaLayout />}>
        <Route path="schema" element={<Schema />} />
        <Route path="dynamic" element={<Dynamic />} />
        <Route path="design" element={<Design />} />
        <Route path="design2" element={<Design2 />} />
        <Route path="content" element={<ContentPage />} />
        <Route path="content2" element={<Content2 />} />
      </Route>
    </>
  );
}

export default function AppRoutes() {
  return (
    // AppStateProvider is above the routes, so progress, alerts and session survive a language switch (/ and /de mount their own Layout).
    <AppStateProvider>
      <Routes>
        <Route element={<Layout />}>{pageRoutes()}</Route>
        <Route path="de" element={<Layout />}>
          {pageRoutes()}
        </Route>
      </Routes>
    </AppStateProvider>
  );
}
