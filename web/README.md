# :iphone: Mimic - Web

The web component for Mimic. Uses [Vue 3](https://vuejs.org), [TypeScript](https://www.typescriptlang.org) and [Stylus](http://stylus-lang.com). This is the actual component that powers the web application. Conduit embeds the build (`dist/`) and serves it to phones on the local network; `npm run build` is run for you by `dotnet publish -c Release` in `conduit/`.

## Development

You will need [Node.js](https://nodejs.org) 20.19 or newer (22 LTS or 24 LTS recommended). The web component uses [Vue 3](https://vuejs.org) and is built with [Vite](https://vite.dev).

After checking out the source, run `npm install` to install all dependencies. You will only need to do this after pulling updates from Github.

During development, you can use `npm run dev` to start a webserver at [localhost:8080](http://localhost:8080). It reloads the UI automatically whenever a file is edited. Note that browsers only allow the encryption Mimic needs on `https://` pages and on `localhost`, so opening the dev server on your phone through your computer's IP address will not be able to connect.

`npm run typecheck` checks the TypeScript code and the component templates.

Building a release bundle can be done using `npm run build`. This type-checks the code and generates a folder called `dist/` that contains all files needed to deploy, including the service worker for the installable web app.

## License

-The web component of Mimic is released under the [MIT](https://github.com/molenzwiebel/Mimic/blob/master/LICENSE) license. See the index README for more info.
