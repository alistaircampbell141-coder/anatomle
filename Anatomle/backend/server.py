from routers.game import router as game_router  # noqa: E402

api_router.include_router(game_router)

# Include the router in the main app
app.include_router(api_router)
