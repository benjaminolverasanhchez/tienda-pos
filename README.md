# Tienda La Esquinita - POS Scanner

Aplicación móvil de Punto de Venta (POS) desarrollada para una tienda de abarrotes. Permite escanear códigos de barras en tiempo real, gestionar un catálogo local persistente, registrar artículos sin código y transferir la lista de productos entre dispositivos mediante WhatsApp.

## Características principales

* **Escáner de códigos de barras estable:** Lectura con cámara usando validación de 3 lecturas consecutivas idénticas para evitar falsos positivos mientras se enfoca el producto.
* **Catálogo local persistente:** Almacenamiento en el dispositivo mediante `AsyncStorage`, sin depender de conexión a internet ni servidores externos para operar.
* **Gestión completa de productos:** Alta automática al escanear un código nuevo, búsqueda por nombre o código, edición de precios/nombres y eliminación de artículos.
* **Venta manual (artículos sin código):** Registro rápido de productos a granel, pan dulce, bolillo, tortillas o frutas mediante atajos predefinidos.
* **Calculadora de cobro y cambio:** Botones rápidos para billetes ($50, $100, $200, $500) y cálculo automático de cambio o monto faltante.
* **Exportación e importación por WhatsApp:** Generación del catálogo en formato JSON listo para compartir y pegado directo para fusionar productos en otro teléfono.
* **Actualizaciones remotas (OTA):** Integración con `expo-updates` y aviso visual dentro de la app para descargar mejoras sin reinstalar el APK.

## Tecnologías utilizadas

* **Framework:** React Native + Expo (Expo Router)
* **Lenguaje:** TypeScript
* **Cámara y escaneo:** `expo-camera`
* **Persistencia local:** `@react-native-async-storage/async-storage`
* **Actualizaciones OTA:** `expo-updates` + EAS Build / EAS Update

## Estructura principal

```text
pos-scanner/
├── assets/
│   └── images/          # icon.png, adaptive-icon.png, splash-icon.png
├── src/
│   └── app/
│       ├── _layout.tsx  # Configuración de navegación sin barra de pestañas
│       └── index.tsx    # Pantalla principal del escáner, ticket y modales
├── app.json             # Configuración de Expo, nombre, íconos y permisos
└── eas.json             # Perfiles de compilación APK (preview / production)
