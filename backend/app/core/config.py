from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "Job Application AI Agent"
    APP_VERSION: str = "0.1.0"

    DEBUG: bool = False

    HOST: str = "0.0.0.0"
    PORT: int = 8000

    DATABASE_URL: str = "sqlite:///./app.db"

    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    GROQ_API_KEY: str = ""
    MODEL_NAME: str = "openai/gpt-oss-20b"

    LOG_LEVEL: str = "INFO"

    # Let job URLs reach private/local addresses (and any port). Local dev only:
    # on a server it lets anyone make the backend's browser read internal hosts (SSRF).
    ALLOW_PRIVATE_JOB_URLS: bool = False

    CORS_ORIGINS: str = "https://job-application-ai-agent-nine.vercel.app,http://localhost:3000,http://127.0.0.1:3000"

    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=True,
        extra="ignore",
    )


settings = Settings()