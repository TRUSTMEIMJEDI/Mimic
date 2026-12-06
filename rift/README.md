# :sparkles: Mimic - Rift

The server-side tunneling components for Mimic that faciliates communication between the mobile clients and Conduit instances without those Conduit instances needing to be exposed to the internet. This is also the component responsible for assigning unique identifiers to Conduit instances for them to identify themselves. All traffic going through Rift is encrypted; Rift (and thus whoever is hosting Rift) cannot read your messages or other sensitive traffic.

Rift is built using [Node.js](https://nodejs.org), [Express](https://expressjs.com) and [TypeScript](https://www.typescriptlang.org). The database is powered by SQLite.

## Development

You will need [Node.js](https://nodejs.org) 22.13 or newer (24 LTS recommended). The database uses Node's built-in `node:sqlite` module, so there are no native modules to compile.

After checking out the source, run `npm install` to install all dependencies. You will only need to do this after pulling updates from Github.

Rift needs a secret to sign its tokens with, passed in the `RIFT_JWT_SECRET` environment variable. The port defaults to `51001` and can be changed with `PORT`. The SQLite database (`database.db`) is created in the current working directory.

During development, you can use `npm run watch` to automatically compile TypeScript files once they are edited. However, it is recommended to simply use `npm start` to start the application, since this will also compile all TypeScript files into Javascript files.

`npm run bundle` acts the same as `npm run watch`, except it will only compile the files once and not listen for edits.

A Docker image can be built with `docker build -t mimic-rift .`. Run it with `docker run -p 51001:51001 -e RIFT_JWT_SECRET=... -v rift-data:/app/data mimic-rift`; the database is stored in `/app/data`.

## License

The Rift component of Mimic is released under the [MIT](https://github.com/molenzwiebel/Mimic/blob/master/LICENSE) license. See the index README for more info.
