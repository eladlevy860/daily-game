import { Suspense, useEffect } from 'react';
import { Route, Switch } from 'wouter';
import { useSession } from '@/lib/store';
import { connectHub, useHub } from '@/lib/hub';
import { Toaster } from '@/components/Toast';
import { PasscodeScreen } from './PasscodeScreen';
import { ProfilePicker } from './ProfilePicker';
import { Layout } from './Layout';
import { HubPage } from './HubPage';
import { PlayPage } from './PlayPage';
import { ProfilePage } from './ProfilePage';
import { RoomPage } from './RoomPage';

export function App() {
  const token = useSession((s) => s.token);
  const profileId = useSession((s) => s.profileId);

  useEffect(() => {
    connectHub(token && profileId ? profileId : null);
  }, [token, profileId]);

  useEffect(() => {
    if (token) void useHub.getState().fetch().catch(() => {});
  }, [token, profileId]);

  return (
    <>
      <Toaster />
      {!token ? (
        <PasscodeScreen />
      ) : !profileId ? (
        <ProfilePicker />
      ) : (
        <Layout>
          <Suspense fallback={<div className="py-20 text-center text-slate-400">Loading…</div>}>
            <Switch>
              <Route path="/" component={HubPage} />
              <Route path="/play/:game/:mode">{(p) => <PlayPage gameId={p.game} mode={p.mode} />}</Route>
              <Route path="/room/:code">{(p) => <RoomPage key={p.code} code={p.code} />}</Route>
              <Route path="/profile/:id">{(p) => <ProfilePage id={p.id} />}</Route>
              <Route>
                <div className="py-20 text-center text-slate-400">Nothing here. </div>
              </Route>
            </Switch>
          </Suspense>
        </Layout>
      )}
    </>
  );
}
