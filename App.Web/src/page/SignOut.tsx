import { useState } from 'react';
import { userRequest } from '../NavState.tsx';
import { useEffectOnce } from '../util/util-main.ts';
import { UserRequestEnum } from '../../../App.Server/dto/shared/user-request-dto.ts';
import { container } from '../style.ts';

export default function SignOut() {
  const [result, setResult] = useState('');

  useEffectOnce(() => {
    (async () => {
      try {
        const data = await userRequest({ requestEnum: UserRequestEnum.SignOut });
        // On success the backend sends the alert (shown in NavState) and isSessionChanged (refreshes NavState).
        if (!data?.success) {
          setResult('Error fetching sign-out');
        }
      } catch {
        setResult('Error fetching sign-out');
      }
    })();
  }, []);

  return (
    <div className={container}>
      <h1>User Sign Out</h1>
      <label>{result}</label>
    </div>
  );
}
