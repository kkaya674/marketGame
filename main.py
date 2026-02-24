"""Main application entry point for Electricity Market Simulation Game."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.config.settings import settings
from app.routes import auth, games, market, portfolio, network, financial, analytics

# Create FastAPI application
app = FastAPI(
    title="Electricity Market Simulation Game",
    description="A realistic electricity market trading simulation platform",
    version=__version__,
    docs_url="/docs",
    redoc_url="/redoc"
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth.router)
app.include_router(games.router)
app.include_router(market.router)
app.include_router(portfolio.router)
app.include_router(network.router)
app.include_router(financial.router)
app.include_router(analytics.router)


@app.get("/")
async def root():
    """Root endpoint - API information."""
    return {
        "service": "electricity-market-game",
        "version": __version__,
        "description": "Electricity Market Simulation Game API",
        "docs": "/docs",
        "health": "/health"
    }


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "service": "electricity-market-game",
        "version": __version__
    }


@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    """Global exception handler for unhandled errors."""
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal server error",
            "error": str(exc) if settings.debug else "An error occurred"
        }
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.debug
    )
