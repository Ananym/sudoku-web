/** A tiny hash router, so the phone's Back button works and no server rewrites are needed. */
export type Route =
	| { name: 'home' }
	| { name: 'play'; id: string }
	| { name: 'edit' }
	| { name: 'scan' }
	| { name: 'library' }
	| { name: 'shared'; payload: string }
	| { name: 'key'; token: string };

function parse(hash: string): Route {
	const h = hash.replace(/^#/, '');
	if (h.startsWith('s=')) return { name: 'shared', payload: h.slice(2) };
	if (h.startsWith('k=')) return { name: 'key', token: h.slice(2) };
	const parts = h.split('/').filter(Boolean);
	if (parts[0] === 'play' && parts[1]) return { name: 'play', id: parts[1] };
	if (parts[0] === 'edit') return { name: 'edit' };
	if (parts[0] === 'scan') return { name: 'scan' };
	if (parts[0] === 'library') return { name: 'library' };
	return { name: 'home' };
}

class Router {
	route = $state<Route>({ name: 'home' });

	init() {
		this.route = parse(location.hash);
		window.addEventListener('hashchange', () => (this.route = parse(location.hash)));
	}

	go(hash: string) {
		location.hash = hash;
	}

	/** Navigate without leaving the current page in the Back history. */
	replace(hash: string) {
		history.replaceState(null, '', location.pathname + location.search + hash);
		this.route = parse(hash);
	}

	back() {
		if (history.length > 1) history.back();
		else this.replace('#/');
	}
}

export const router = new Router();
