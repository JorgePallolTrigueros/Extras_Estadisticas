-- Volcado de 2024-07-07. Usar solo en una base nueva y vacía. Detenerse ante el primer error.
CREATE TABLE `serie` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(45) DEFAULT NULL,
  `descripcion` longtext,
  `anio` int DEFAULT NULL,
  `origen` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
