import type { Plugin } from "vite";
import { handleApiAndUploads, SqliteCampusStore } from "./sqliteStore.mjs";

export function sqliteApiPlugin(projectRoot: string): Plugin {
  const store = new SqliteCampusStore(projectRoot);

  const attachMiddleware = (middlewares: {
    use: (fn: (req: any, res: any, next: () => void) => void) => void;
  }) => {
    middlewares.use((req, res, next) => {
      handleApiAndUploads(req, res, store)
        .then((handled) => {
          if (!handled) next();
        })
        .catch((err) => {
          res.statusCode = 500;
          res.end(String(err));
        });
    });
  };

  return {
    name: "ucu-sqlite-api",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
