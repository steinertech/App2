import { useLocation } from 'react-router-dom';
import { container } from '../style.ts';
import { languageFromPathname, translate } from '../util/util-i18n.ts';

export default function App() {
  const language = languageFromPathname(useLocation().pathname);

  return (
    <div className={container}>
      <div className="prose">
        <h1>{translate('Home', language)}</h1>
        <p>{translate('Welcome to demo app.', language)}</p>
      </div>
    </div>
  );
}
