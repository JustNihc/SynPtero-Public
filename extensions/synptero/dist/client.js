import { definePterodactylExtension } from '@pterodactyl/sdk';

export default definePterodactylExtension({
    setup({ screens }) {
        screens.register('control', () => import('./ControlScreen.js'));
        screens.register('server-subdomains', () => import('./ServerSubdomainsScreen.js'));
    },
});
