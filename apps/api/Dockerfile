FROM mcr.microsoft.com/dotnet/sdk:10.0-alpine AS build
WORKDIR /src

COPY ["src/FutebolAtemporal.Api/FutebolAtemporal.Api.csproj", "src/FutebolAtemporal.Api/"]
COPY ["src/FutebolAtemporal.Application/FutebolAtemporal.Application.csproj", "src/FutebolAtemporal.Application/"]
COPY ["src/FutebolAtemporal.Domain/FutebolAtemporal.Domain.csproj", "src/FutebolAtemporal.Domain/"]
COPY ["src/FutebolAtemporal.Infrastructure/FutebolAtemporal.Infrastructure.csproj", "src/FutebolAtemporal.Infrastructure/"]
RUN dotnet restore "src/FutebolAtemporal.Api/FutebolAtemporal.Api.csproj" --use-current-runtime -p:PublishReadyToRun=true

COPY . .
# ReadyToRun: a imagem já leva o código compilado. O Cloud Run desliga a API sem uso, e compilar tudo
# de novo a cada partida atrasava o primeiro acesso.
RUN dotnet publish "src/FutebolAtemporal.Api/FutebolAtemporal.Api.csproj" -c Release -o /app/publish \
    --use-current-runtime --self-contained false -p:PublishReadyToRun=true -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine AS final
WORKDIR /app

RUN apk add --no-cache icu-libs tzdata
ENV DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false
ENV TZ=America/Sao_Paulo
ENV ASPNETCORE_ENVIRONMENT=Production

COPY --from=build /app/publish .

USER app
EXPOSE 8080
ENTRYPOINT ["dotnet", "FutebolAtemporal.Api.dll"]
