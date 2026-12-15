onRecordAuthRequest((event) => {
  if (event.authMethod === "password") {
    const { secret, duration } = event.collection.authToken;
    const key = event.record.tokenKey() + secret;
    const claims = $security.parseJWT(event.token, key);
    if (claims.iat === undefined) {
      claims.iat = claims.exp - duration;
      event.token = $security.createJWT(claims, key, duration);
    }
  }
  return event.next();
}, "game_players", "game_admins");

// Push revocation authenticates with its own capability.
routerAdd(
  "POST",
  "/api/questions/v1/push/revoke",
  (e) => {
    try {
      return e.json(200, require(`${__hooks}/lib/api.js`).handle(e, "push/revoke"));
    } catch (error) {
      if (error.businessCode)
        return e.json(error.status || 400, {
          error: { code: error.businessCode, message: error.message },
        });
      e.app.logger().error("Push revoke request failed");
      return e.json(500, {
        error: { code: "INTERNAL_ERROR", message: "操作失败，请稍后重试" },
      });
    }
  },
  $apis.bodyLimit(2048),
);

routerAdd("GET", "/api/questions/v1/invitations/{code}", (e) => {
  const api = require(`${__hooks}/lib/api.js`);
  return api.respond(e, () => api.publicInvitation(e));
});

routerAdd(
  "DELETE",
  "/api/questions/v1/admin/invitations/{id}",
  (e) => {
    const api = require(`${__hooks}/lib/api.js`);
    return api.respond(e, () =>
      api.handle(e, `admin/invitations/${e.request.pathValue("id")}`),
    );
  },
  $apis.requireAuth("game_players", "game_admins"),
);

routerAdd(
  "DELETE",
  "/api/questions/v1/admin/minigames/releases/{id}",
  (e) => {
    const api = require(`${__hooks}/lib/api.js`);
    return api.respond(e, () =>
      api.handle(e, `admin/minigames/releases/${e.request.pathValue("id")}`),
    );
  },
  $apis.requireAuth("game_players", "game_admins"),
);

for (const method of ["GET", "POST", "PATCH", "PUT"]) {
  routerAdd(
    method,
    "/api/questions/v1/{path...}",
    (e) => {
      const api = require(`${__hooks}/lib/api.js`);
      return api.respond(e, () => api.handle(e));
    },
    $apis.requireAuth("game_players", "game_admins"),
    $apis.bodyLimit(2500000),
  );
}

for (const suffix of ["", "/{path...}"]) {
  routerAdd(
    "DELETE",
    "/api/questions/v1/admin/home-letters" + suffix,
    (e) => {
      const api = require(`${__hooks}/lib/api.js`);
      const path = ["admin/home-letters", e.request.pathValue("path")].filter(Boolean).join("/");
      return api.respond(e, () => api.handle(e, path));
    },
    $apis.requireAuth("game_players", "game_admins"),
    $apis.bodyLimit(16384),
  );
}
