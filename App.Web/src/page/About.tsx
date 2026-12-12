import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch, useEffectOnce, VERSION_CLIENT } from '../util/util-main.ts';
import { container } from '../style.ts';
import { languageFromPathname, translate } from '../util/util-i18n.ts';
import type { VersionResponseDto } from '../../../App.Server/dto/shared/version-dto.ts';

/** Key/value pairs of one source; a pair with an undefined value is not shown. */
function entryListText(entryList: [string, unknown][]) {
  return entryList
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value};`)
    .join(' ');
}

export default function About() {
  const location = useLocation();
  const language = languageFromPathname(location.pathname);
  const [server, setServer] = useState('');

  useEffectOnce(() => {
    const handleVersionClick = async () => {
      try {
        // apiFetch sends the language of the current url (ApiRequestDto.language); `language` only re-runs the effect.
        const data = await apiFetch<VersionResponseDto>('version', undefined, { credentials: 'include' });
        if (data === undefined) {
          setServer('Error fetching version');
          return;
        }
        setServer(
          entryListText([
            ['Version', data.version],
            ['Domain', data.domainName],
            ['Email', data.email],
            ['Project', data.projectName],
            ['Text', data.text],
          ]),
        );
      } catch {
        setServer('Error fetching version');
      }
    };

    handleVersionClick();
  }, [language]);

  return (
    <div className={container}>
      <div className="prose">
        <h1>{translate('About', language)}</h1>
        <p>{translate('Demo app.', language)}</p>
      </div>
      <div className="flex flex-col text-xs">
        <span>
          <span className="font-semibold">Client:</span> {entryListText([['Version', VERSION_CLIENT]])}
        </span>
        <span>
          <span className="font-semibold">Server:</span> {server}
        </span>
      </div>
    </div>
  );
}
